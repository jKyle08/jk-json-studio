# JSON Kit — User Guide

## Getting Started

Open JSON Kit in your browser. A sample API JSON document is preloaded so you can immediately format, explore, query, validate, compare, or convert data.

> **Important:** JSON Kit has no accounts and does not save documents across page refreshes. Always click **Download** (or **Export ZIP**) to save files you want to keep.

## Common Workflows

### 1. Editing & Formatting JSON
- Use the **Editor** toolbar to **Format**, **Minify**, **Sort Keys**, **Validate**, toggle **Strict JSON / JSONC Mode**, or lock a tab as **Read-Only**.
- Double-click any tab title to rename it.
- Click the **Split Editor** icon on the right side of the tab bar to edit two temporary documents side by side.
- Click any inline syntax diagnostic above the editor (or in the Status Bar) to jump the cursor directly to that line and column.

### 2. Exploring Nested Structures & Tables
- Switch to **Explorer** in the Activity Bar.
- Use **Tree View** to search keys/values and hover any node to copy its **Value**, **JSON Pointer**, or **JSONPath**.
- Use **Table View** on arrays of objects to sort, filter, toggle columns, expand raw JSON rows, and export CSV.

### 3. Comparing Two Documents (JSON Diff)
- Switch to **JSON Diff**, choose Left and Right tabs (or click **Load v2 Sample**), and toggle between **Side-by-Side**, **Unified**, and **Tree Diff**.
- Switch array matching between **By Index** and **By Identity Property** (e.g., `id`), ignore noisy paths like `$.timestamp`, and click **Export Report**.

### 4. Validating Against JSON Schema (Draft 2020-12)
- Switch to **Schema Validator**, edit or import a Draft 2020-12 JSON Schema, and click **Validate Against Schema**.

### 5. Converting Formats & Importing/Exporting Files
- Drag and drop `.json`, `.jsonc`, `.yaml`, `.yml`, `.csv`, `.xml`, or `.txt` files anywhere onto the window.
- Use **Converters** for bidirectional YAML, CSV, and XML conversions with explicit data-loss and mapping warnings.
- Click the **Archive (ZIP)** icon in the Sidebar to bundle selected temporary tabs into a single `.zip` download.
