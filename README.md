# Markdown Viewer

A local web app to browse Markdown files from linked folders, auto-convert them to HTML, and render Mermaid diagrams.

## Features

- Link one or multiple folders that contain `.md` files
- Click folder paths to switch browsing context
- Click any Markdown file to auto-convert and preview
- Mermaid rendering with:
  - local Mermaid engine (`11.12.3`)
  - fallback rendering service when local parse fails
- Detailed error visibility in UI and browser console
- Restart helper script with cache cleanup (`restart_server.sh`)

## Requirements

Install the following tools on your machine:

- Node.js 18+ (recommended: latest LTS)
- npm (bundled with Node.js)
- git (for version control)
- curl (optional, for API testing)

Check versions:

```bash
node -v
npm -v
git --version
curl --version
```

## Install

From project root:

```bash
npm install
```

## Run

### Standard start

```bash
npm start
```

App URL: `http://localhost:3000`

### Restart + clear cache

```bash
./restart_server.sh
```

This script:
1. Stops existing `server.js` process
2. Clears generated HTML cache in `output/*.html`
3. Starts the server again

## How to Use

1. Open `http://localhost:3000`
2. In the sidebar, enter an absolute folder path and click **Link Folder**
3. Click any linked folder in the folder list to browse its files
4. Click a Markdown file to preview rendered HTML

## API (current)

- `GET /api/files` → list `.md` files from active folder
- `GET /api/folders` → list linked folders + active folder
- `POST /api/source-folder` → add/link folder path
- `POST /api/source-folder/select` → switch active folder
- `DELETE /api/source-folder` → remove linked folder
- `POST /api/convert/:filename` → convert markdown to html

## Deployment Notes

This app is currently designed for trusted local/internal use.

If deploying beyond localhost/internal network, put it behind a reverse proxy and add:

- Authentication
- HTTPS
- Rate limiting
- Request/body size limits tuned for production
- Network egress controls (because Mermaid fallback uses external service)

## Security Review (Potential Issues)

### 1) Arbitrary Folder Linking (High)
The app allows users to link any filesystem path if they can access the UI/API. This can expose sensitive local files as browsable markdown.

Mitigation suggestions:
- Restrict linked folders to an allowlisted base directory
- Add authentication/authorization
- Validate and reject paths outside allowed root

### 2) No Authentication on APIs (High)
All APIs are open by default.

Mitigation suggestions:
- Add auth (session/token/basic auth behind reverse proxy)
- Limit network exposure to localhost/VPN/internal subnet

### 3) Mermaid Fallback Sends Diagram Data to External Service (Medium)
When local rendering fails, diagram text is posted to `kroki.io`.

Mitigation suggestions:
- Disable fallback in sensitive environments
- Self-host Kroki if fallback is required
- Add explicit config toggle for fallback behavior

### 4) Stored Linked Folder Paths (Low/Privacy)
`linked-folders.json` stores local absolute paths and may reveal system structure.

Mitigation suggestions:
- Keep `linked-folders.json` out of git (already ignored)
- Protect host-level file permissions

## Troubleshooting

### Mermaid still reports syntax error

- Use `./restart_server.sh` to clear cached HTML and restart
- Hard refresh browser (`Ctrl+Shift+R`)
- Check browser devtools console for detailed Mermaid parser diagnostics

### API not reachable

- Confirm process is running: `ps -ef | grep "node server.js"`
- Restart server with: `./restart_server.sh`

## License

ISC
