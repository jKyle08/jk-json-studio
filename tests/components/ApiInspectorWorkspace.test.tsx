import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { ApiInspectorWorkspace } from '@/features/api-inspector/ApiInspectorWorkspace';

describe('ApiInspectorWorkspace (Feature 09 — API Response Inspector)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders structured response metadata separately from pretty-printed JSON and masks sensitive response headers', () => {
    render(<ApiInspectorWorkspace />);

    expect(screen.getByText('API Response Inspector')).toBeInTheDocument();
    expect(screen.getByTestId('response-status-badge')).toHaveTextContent('200 OK');
    expect(screen.getByTestId('response-json-validity')).toHaveTextContent('Valid JSON');
    expect(screen.getByTestId('pretty-json-preview')).toHaveTextContent('Ada Lovelace');

    // Switch to Headers tab and verify Set-Cookie is masked by default
    fireEvent.click(screen.getByRole('tab', { name: /Headers/i }));
    const headersTable = screen.getByRole('table');
    expect(within(headersTable).getByText('Set-Cookie')).toBeInTheDocument();
    expect(within(headersTable).queryByText(/session_id=s_9f82a1c4e7b0/)).not.toBeInTheDocument();
    expect(within(headersTable).getByText('••••••••••••')).toBeInTheDocument();

    // Reveal sensitive header on explicit user action
    fireEvent.click(within(headersTable).getByRole('button', { name: /Reveal Set-Cookie/i }));
    expect(within(headersTable).getByText(/session_id=s_9f82a1c4e7b0/)).toBeInTheDocument();
  });

  it('handles invalid JSON responses and empty 204 responses distinctly', () => {
    render(<ApiInspectorWorkspace />);

    const statusInput = screen.getByLabelText('HTTP Status Code');
    const bodyTextarea = screen.getByLabelText('Response Body');

    // Invalid JSON
    fireEvent.change(statusInput, { target: { value: '502' } });
    fireEvent.change(bodyTextarea, { target: { value: '<html>502 Bad Gateway</html>' } });

    expect(screen.getByTestId('response-status-badge')).toHaveTextContent('502 Bad Gateway');
    expect(screen.getByTestId('response-json-validity')).toHaveTextContent('Invalid JSON');
    expect(screen.getByText(/Invalid Response JSON \(Parse Error\)/i)).toBeInTheDocument();

    // Empty 204 response
    fireEvent.change(statusInput, { target: { value: '204' } });
    fireEvent.change(bodyTextarea, { target: { value: '' } });

    expect(screen.getByTestId('response-status-badge')).toHaveTextContent('204 No Content');
    expect(screen.getByTestId('response-json-validity')).toHaveTextContent('Empty Body');
    expect(screen.getByText('Empty Response Body')).toBeInTheDocument();
  });

  it('supports Raw HTTP response inspection mode and parses status, headers, and body', () => {
    render(<ApiInspectorWorkspace />);

    fireEvent.click(screen.getByRole('tab', { name: /Raw HTTP/i }));
    const rawTextarea = screen.getByLabelText('Raw HTTP Response');

    fireEvent.change(rawTextarea, {
      target: {
        value: [
          'HTTP/1.1 404 Not Found',
          'Content-Type: application/json',
          'Authorization: Bearer top_secret_value',
          '',
          '{"error": {"code": "NOT_FOUND", "message": "User not found"}}',
        ].join('\n'),
      },
    });

    expect(screen.getByTestId('response-status-badge')).toHaveTextContent('404 Not Found');
    expect(screen.getByTestId('response-json-validity')).toHaveTextContent('Valid JSON');

    // Check Analysis tab detects error envelope
    fireEvent.click(screen.getByRole('tab', { name: /Analysis/i }));
    expect(screen.getByText('error-envelope')).toBeInTheDocument();
    expect(screen.getAllByText('User not found').length).toBeGreaterThan(0);
  });

  it('supports Tree View inspection, search, and Property Inspector on valid JSON responses', () => {
    render(<ApiInspectorWorkspace />);

    fireEvent.click(screen.getByRole('tab', { name: /Tree View/i }));
    expect(screen.getByRole('tree', { name: 'JSON Tree View' })).toBeInTheDocument();
    expect(screen.getByLabelText('Property Inspector')).toBeInTheDocument();

    // Search for a property in the tree
    const searchInput = screen.getByLabelText('Search JSON tree');
    fireEvent.change(searchInput, { target: { value: 'total_pages' } });
    expect(screen.getByText(/1 \/ 1/)).toBeInTheDocument();
  });

  it('imports a local JSON response file without making any network requests', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(<ApiInspectorWorkspace />);

    const fileInput = screen.getByLabelText('Import response file') as HTMLInputElement;
    const file = new File(
      [JSON.stringify({ items: [{ id: 'x1' }], nextCursor: 'cur_9' })],
      'imported-response.json',
      { type: 'application/json' }
    );

    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByTestId('pretty-json-preview')).toHaveTextContent('"nextCursor": "cur_9"');
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('executes optional HTTP fetch only on explicit Send Request, masks auth headers, does not persist secrets, and explains CORS errors', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    render(<ApiInspectorWorkspace />);

    // Switch to HTTP Request mode — must NOT auto-fetch
    fireEvent.click(screen.getByRole('tab', { name: /HTTP Request/i }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText(/Direct Browser Request \(No Proxy Backend\)/i)).toBeInTheDocument();

    // Enter URL and sensitive Authorization header
    fireEvent.change(screen.getByLabelText('Request URL'), {
      target: { value: 'https://api.example.com/v1/profile' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Add Header/i }));

    const headerName2 = screen.getByLabelText('Request header name 2');
    const headerVal2 = screen.getByLabelText('Request header value 2') as HTMLInputElement;
    fireEvent.change(headerName2, { target: { value: 'Authorization' } });
    fireEvent.change(headerVal2, { target: { value: 'Bearer super_secret_jwt' } });

    // Input type must be masked ("password") for sensitive headers
    expect(headerVal2.type).toBe('password');

    // Simulate CORS / network failure
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    fireEvent.click(screen.getByRole('button', { name: /Send Request/i }));

    await waitFor(() => {
      const alert = screen.getByRole('alert');
      expect(within(alert).getByText(/Network or CORS Request Failure/i)).toBeInTheDocument();
      expect(within(alert).getByText(/Access-Control-Allow-Origin/i)).toBeInTheDocument();
    });

    // Simulate successful HTTP 200 JSON response
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 7, status: 'active' }), {
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'application/json' },
      })
    );
    fireEvent.click(screen.getByRole('button', { name: /Send Request/i }));

    await waitFor(() => {
      expect(screen.getByTestId('pretty-json-preview')).toHaveTextContent('"status": "active"');
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    // Verify no secrets were persisted in localStorage or sessionStorage
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });
});
