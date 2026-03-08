const express = require('express');
const fs = require('fs-extra');
const path = require('path');
const { marked } = require('marked');

const app = express();
const PORT = 3000;

const MERMAID_MODULE_URL = 'https://cdn.jsdelivr.net/npm/mermaid@11.12.3/dist/mermaid.esm.min.mjs';
const MERMAID_FALLBACK_RENDER_URL = 'https://kroki.io/mermaid/svg';
const HTML_RENDERER_VERSION = '2026-03-08-mermaid-engine-v2';

function isValidFilename(filename, extension) {
    const expectedExt = `.${extension}`;
    const parsed = path.parse(filename);
    const hasOnlyBaseName = parsed.base === filename;
    const hasExpectedExtension = parsed.ext.toLowerCase() === expectedExt;
    return Boolean(filename) && hasOnlyBaseName && hasExpectedExtension;
}

function escapeHtml(value) {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function normalizeIndent(source) {
    const lines = source.replace(/\t/g, '  ').split(/\r?\n/);
    const nonEmptyLines = lines.filter(line => line.trim().length > 0);

    if (nonEmptyLines.length === 0) {
        return '';
    }

    const minIndent = nonEmptyLines.reduce((min, line) => {
        const indent = (line.match(/^\s*/) || [''])[0].length;
        return Math.min(min, indent);
    }, Number.MAX_SAFE_INTEGER);

    return lines
        .map(line => line.slice(Math.min(minIndent, line.length)).trimEnd())
        .join('\n')
        .trim();
}

function renderMermaidBlocks(mdContent) {
    return mdContent.replace(/^[ \t]*```\s*mermaid[^\r\n]*\r?\n([\s\S]*?)^[ \t]*```\s*$/gim, (_, code) => {
        const normalized = normalizeIndent(code);
        return `<div class="mermaid">\n${escapeHtml(normalized)}\n</div>\n`;
    });
}

function buildHtmlDocument(title, bodyHtml) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="renderer-version" content="${HTML_RENDERER_VERSION}" />
    <title>${escapeHtml(title)}</title>
    <style>
        :root { color-scheme: light; }
        body {
            margin: 0;
            padding: 32px;
            font-family: Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
            line-height: 1.6;
            color: #1f2937;
            background: #f8fafc;
        }
        main {
            max-width: 960px;
            margin: 0 auto;
            background: #ffffff;
            border: 1px solid #e5e7eb;
            border-radius: 10px;
            padding: 28px;
        }
        pre {
            overflow-x: auto;
            background: #0f172a;
            color: #e2e8f0;
            padding: 14px;
            border-radius: 8px;
        }
        code {
            font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        }
        table {
            border-collapse: collapse;
            width: 100%;
        }
        th, td {
            border: 1px solid #d1d5db;
            padding: 8px;
            text-align: left;
        }
        .mermaid {
            background: #ffffff;
            border: 1px solid #e5e7eb;
            border-radius: 8px;
            padding: 12px;
            margin: 18px 0;
            overflow-x: auto;
        }
    </style>
</head>
<body>
    <main>
        ${bodyHtml}
    </main>
    <script type="module">
        const directMermaidNodes = Array.from(document.querySelectorAll('.mermaid'));
        const fencedCodeNodes = Array.from(document.querySelectorAll('pre > code.language-mermaid, pre > code.lang-mermaid'));

        const convertedMermaidNodes = fencedCodeNodes.map((codeNode) => {
            const preNode = codeNode.parentElement;
            const container = document.createElement('div');
            container.className = 'mermaid';
            container.textContent = codeNode.textContent || '';

            if (preNode && preNode.parentNode) {
                preNode.parentNode.replaceChild(container, preNode);
            }

            return container;
        });

        const diagramNodes = [...directMermaidNodes, ...convertedMermaidNodes];

        const toSourceWithLineNumbers = (value) => {
            return value
                .split('\\n')
                .map((line, lineIndex) => String(lineIndex + 1).padStart(3, '0') + ': ' + line)
                .join('\\n');
        };

        const normalizeDiagramText = (value) => {
            let normalized = (value || '')
                .replace(/\\u00a0/g, ' ')
                .replace(/[\\u200B-\\u200D\\uFEFF]/g, '')
                .replace(/[“”]/g, '"')
                .replace(/[‘’]/g, "'")
                .replace(/\\r\\n/g, '\\n')
                .trim();

            normalized = normalized
                    .replace(new RegExp('^\\x60\\x60\\x60\\s*mermaid\\s*\\n?', 'i'), '')
                    .replace(new RegExp('^\\x60\\x60\\x60\\s*\\n?', 'i'), '')
                    .replace(new RegExp('\\n?\\x60\\x60\\x60\\s*$', 'i'), '')
                .trim();

            return normalized;
        };

        try {
            const mermaidModule = await import('${MERMAID_MODULE_URL}');
            const mermaid = mermaidModule.default;

            mermaid.initialize({ startOnLoad: false, securityLevel: 'loose' });

            console.info('[Mermaid] Runtime initialized', {
                version: mermaid?.version,
                diagramCount: diagramNodes.length,
                rendererVersion: '${HTML_RENDERER_VERSION}',
            });

            for (let index = 0; index < diagramNodes.length; index += 1) {
                const node = diagramNodes[index];
                const source = normalizeDiagramText(node.textContent);

                if (!source) {
                    console.error('[Mermaid] Empty diagram source', { index });
                    continue;
                }

                try {
                    await mermaid.parse(source);
                    const { svg } = await mermaid.render('mermaid-diagram-' + index, source);
                    node.innerHTML = svg;
                } catch (error) {
                    console.error('[Mermaid] Diagram render failed', {
                        index,
                        message: error?.message,
                        stack: error?.stack,
                        hash: error?.hash,
                        parserContext: {
                            token: error?.hash?.token,
                            line: error?.hash?.line,
                            loc: error?.hash?.loc,
                            text: error?.hash?.text,
                            expected: error?.hash?.expected,
                        },
                        mermaidVersion: mermaid?.version,
                        sourceWithLineNumbers: toSourceWithLineNumbers(source),
                        error,
                        source,
                    });

                    try {
                        const fallbackResponse = await fetch('${MERMAID_FALLBACK_RENDER_URL}', {
                            method: 'POST',
                            headers: { 'Content-Type': 'text/plain' },
                            body: source,
                        });

                        if (!fallbackResponse.ok) {
                            const fallbackBody = await fallbackResponse.text();
                            throw new Error('Fallback service failed: ' + fallbackResponse.status + ' ' + fallbackResponse.statusText + ' - ' + fallbackBody);
                        }

                        const fallbackSvg = await fallbackResponse.text();
                        node.innerHTML = fallbackSvg;
                        console.warn('[Mermaid] Rendered with fallback service engine', {
                            index,
                            engine: 'kroki',
                            mermaidVersion: mermaid?.version,
                        });
                    } catch (fallbackError) {
                        console.error('[Mermaid] Fallback service render failed', {
                            index,
                            fallbackError,
                            sourceWithLineNumbers: toSourceWithLineNumbers(source),
                        });
                    }
                }
            }
        } catch (error) {
            console.error('[Mermaid] Failed to load Mermaid module', {
                error,
                moduleUrl: '${MERMAID_MODULE_URL}',
                diagrams: diagramNodes.map((node, index) => ({
                    index,
                    source: normalizeDiagramText(node.textContent),
                })),
            });
        }
    </script>
</body>
</html>`;
}

// Đảm bảo thư mục tồn tại
const inputDir = path.join(__dirname, 'input');
const outputDir = path.join(__dirname, 'output');
const settingsPath = path.join(__dirname, 'linked-folders.json');
let linkedFolders = [inputDir];
let activeFolder = inputDir;
fs.ensureDirSync(inputDir);
fs.ensureDirSync(outputDir);

async function loadFolderSettings() {
    try {
        const exists = await fs.pathExists(settingsPath);
        if (!exists) return;

        const raw = await fs.readFile(settingsPath, 'utf-8');
        const parsed = JSON.parse(raw);

        if (!Array.isArray(parsed.linkedFolders)) return;

        const uniqueFolders = [...new Set(parsed.linkedFolders.map(folder => path.resolve(folder)))];
        const existingFolders = [];
        for (const folder of uniqueFolders) {
            try {
                const stats = await fs.stat(folder);
                if (stats.isDirectory()) existingFolders.push(folder);
            } catch {
                // ignore missing folder
            }
        }

        if (existingFolders.length === 0) {
            linkedFolders = [inputDir];
            activeFolder = inputDir;
            return;
        }

        linkedFolders = existingFolders;
        const parsedActive = typeof parsed.activeFolder === 'string' ? path.resolve(parsed.activeFolder) : inputDir;
        activeFolder = linkedFolders.includes(parsedActive) ? parsedActive : linkedFolders[0];
    } catch {
        linkedFolders = [inputDir];
        activeFolder = inputDir;
    }
}

async function saveFolderSettings() {
    await fs.writeFile(
        settingsPath,
        JSON.stringify({ linkedFolders, activeFolder }, null, 2),
        'utf-8'
    );
}

app.use(express.static('public'));
app.use('/output', express.static(outputDir));
app.use(express.json({ limit: '25mb' }));

// API: Lấy danh sách file
app.get('/api/files', async (req, res) => {
    try {
        const mdFiles = (await fs.readdir(activeFolder)).filter(f => f.endsWith('.md'));
        res.json({ mdFiles, sourceDir: activeFolder });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/folders', async (req, res) => {
    res.json({
        folders: linkedFolders,
        activeFolder,
    });
});

app.post('/api/source-folder', async (req, res) => {
    const { folderPath } = req.body || {};

    if (typeof folderPath !== 'string' || folderPath.trim() === '') {
        return res.status(400).json({ error: 'Folder path is required.' });
    }

    const normalizedPath = path.resolve(folderPath.trim());

    try {
        const stats = await fs.stat(normalizedPath);
        if (!stats.isDirectory()) {
            return res.status(400).json({ error: 'Provided path is not a directory.' });
        }

        const mdFiles = (await fs.readdir(normalizedPath)).filter(f => f.endsWith('.md'));

        if (!linkedFolders.includes(normalizedPath)) {
            linkedFolders.push(normalizedPath);
        }

        activeFolder = normalizedPath;
        await saveFolderSettings();
        res.json({ success: true, sourceDir: activeFolder, mdFilesCount: mdFiles.length, folders: linkedFolders });
    } catch (err) {
        res.status(400).json({ error: 'Failed to access folder: ' + err.message });
    }
});

app.post('/api/source-folder/select', async (req, res) => {
    const { folderPath } = req.body || {};

    if (typeof folderPath !== 'string' || folderPath.trim() === '') {
        return res.status(400).json({ error: 'Folder path is required.' });
    }

    const normalizedPath = path.resolve(folderPath.trim());
    if (!linkedFolders.includes(normalizedPath)) {
        return res.status(404).json({ error: 'Folder is not linked.' });
    }

    try {
        const stats = await fs.stat(normalizedPath);
        if (!stats.isDirectory()) {
            return res.status(400).json({ error: 'Provided path is not a directory.' });
        }

        activeFolder = normalizedPath;
        await saveFolderSettings();
        const mdFiles = (await fs.readdir(activeFolder)).filter(f => f.endsWith('.md'));
        res.json({ success: true, sourceDir: activeFolder, mdFilesCount: mdFiles.length });
    } catch (err) {
        res.status(400).json({ error: 'Failed to access folder: ' + err.message });
    }
});

app.delete('/api/source-folder', async (req, res) => {
    const { folderPath } = req.body || {};

    if (typeof folderPath !== 'string' || folderPath.trim() === '') {
        return res.status(400).json({ error: 'Folder path is required.' });
    }

    const normalizedPath = path.resolve(folderPath.trim());
    if (!linkedFolders.includes(normalizedPath)) {
        return res.status(404).json({ error: 'Folder is not linked.' });
    }

    if (linkedFolders.length === 1) {
        return res.status(400).json({ error: 'Cannot delete the last linked folder.' });
    }

    linkedFolders = linkedFolders.filter(folder => folder !== normalizedPath);

    if (activeFolder === normalizedPath) {
        activeFolder = linkedFolders[0] || inputDir;
    }

    try {
        await saveFolderSettings();
        const mdFiles = (await fs.readdir(activeFolder)).filter(f => f.endsWith('.md'));
        res.json({
            success: true,
            folders: linkedFolders,
            activeFolder,
            mdFilesCount: mdFiles.length,
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to delete linked folder: ' + err.message });
    }
});

app.post('/api/convert/:filename', async (req, res) => {
    const filename = req.params.filename;

    if (!isValidFilename(filename, 'md')) {
        return res.status(400).json({ error: 'Invalid markdown filename' });
    }

    const inputPath = path.join(activeFolder, filename);
    const htmlName = filename.replace('.md', '.html');
    const outputPath = path.join(outputDir, htmlName);

    try {
        const inputStat = await fs.stat(inputPath);
        const outputExists = await fs.pathExists(outputPath);

        if (outputExists) {
            const outputStat = await fs.stat(outputPath);
            if (outputStat.mtimeMs >= inputStat.mtimeMs) {
                const outputHtml = await fs.readFile(outputPath, 'utf-8');
                const hasCurrentRenderer = outputHtml.includes(`content="${HTML_RENDERER_VERSION}"`);

                if (hasCurrentRenderer) {
                    return res.json({ success: true, html: htmlName, cached: true });
                }
            }
        }

        console.log(`Converting ${filename}...`);
        const markdownContent = await fs.readFile(inputPath, 'utf-8');
        const markdownWithMermaid = renderMermaidBlocks(markdownContent);

        const bodyHtml = marked.parse(markdownWithMermaid, {
            gfm: true,
            breaks: false,
        });

        const htmlDocument = buildHtmlDocument(filename, bodyHtml);
        await fs.writeFile(outputPath, htmlDocument, 'utf-8');

        console.log(`Converted to ${htmlName}`);
        res.json({ success: true, html: htmlName, cached: false });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Conversion failed: ' + err.message });
    }
});

app.delete('/api/file/:type/:filename', async (req, res) => {
    const { type, filename } = req.params;

    if (type !== 'md' && type !== 'html') {
        return res.status(400).json({ error: 'Invalid file type' });
    }

    if (!isValidFilename(filename, type)) {
        return res.status(400).json({ error: `Invalid ${type} filename` });
    }

    const targetDir = type === 'md' ? inputDir : outputDir;
    const targetPath = path.join(targetDir, filename);

    try {
        const exists = await fs.pathExists(targetPath);
        if (!exists) {
            return res.status(404).json({ error: 'File not found' });
        }

        await fs.remove(targetPath);
        res.json({ success: true, deleted: { type, filename } });
    } catch (err) {
        res.status(500).json({ error: 'Delete failed: ' + err.message });
    }
});

loadFolderSettings()
    .then(() => {
        return app.listen(PORT, () => {
            console.log(`Server running at http://localhost:${PORT}`);
            console.log(`Input folder: ${inputDir}`);
            console.log(`Output folder: ${outputDir}`);
            console.log(`Active folder: ${activeFolder}`);
        });
    })
    .catch((error) => {
        console.error('Failed to load folder settings:', error);
        app.listen(PORT, () => {
            console.log(`Server running at http://localhost:${PORT}`);
            console.log(`Input folder: ${inputDir}`);
            console.log(`Output folder: ${outputDir}`);
            console.log(`Active folder: ${activeFolder}`);
        });
    });
