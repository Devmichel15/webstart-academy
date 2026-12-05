import { useState, useCallback, useMemo } from 'react'
import { CodeEditor } from './CodeEditor.jsx'
import { PreviewFrame } from './PreviewFrame.jsx'
import { LabConsole } from './LabConsole.jsx'
import { LabToolbar } from './LabToolbar.jsx'
import { InfoPanel } from './InfoPanel.jsx'
import { highlightCode } from './SyntaxHighlighter.js'
import { formatCSS, formatHTML } from '../../utils/formatCode.js'

export function CodeLab({
  initialHtml = '<h1>WebStart Lab</h1>\n<p>Edite aqui!</p>',
  initialCss = 'body { font-family: sans-serif; padding: 1rem; }\nh1 { color: #059669; }',
  lab = null,
}) {
  const formattedInitialHtml = useMemo(() => formatHTML(initialHtml), [initialHtml])
  const formattedInitialCss = useMemo(() => formatCSS(initialCss), [initialCss])
  const [html, setHtml] = useState(formattedInitialHtml)
  const [css, setCss] = useState(formattedInitialCss)
  const [logs, setLogs] = useState(() => [
    { type: 'success', message: 'HTML compilado com sucesso', detail: `${formattedInitialHtml.length} caracteres` },
    { type: 'success', message: 'CSS atualizado', detail: `${formattedInitialCss.length} caracteres` },
  ])
  const [showHint, setShowHint] = useState(false)
  const [showSolution, setShowSolution] = useState(false)
  const [executed, setExecuted] = useState(true)
  const [previewExpanded, setPreviewExpanded] = useState(false)
  const [activeEditor, setActiveEditor] = useState('html')

  const addLog = useCallback((type, message, detail) => {
    setLogs((prev) => [...prev, { type, message, detail }])
  }, [])

  const handleExecute = useCallback(() => {
    setExecuted(true)
    addLog('success', 'HTML compilado com sucesso', `${html.length} caracteres`)
    addLog('success', 'CSS atualizado', `${css.length} caracteres`)
  }, [html, css, addLog])

  const handleReset = useCallback(() => {
    setHtml(formattedInitialHtml)
    setCss(formattedInitialCss)
    setLogs([])
    setExecuted(false)
    setShowHint(false)
    setShowSolution(false)
    addLog('info', 'Código restaurado ao estado inicial')
  }, [formattedInitialHtml, formattedInitialCss, addLog])

  const handleCopy = useCallback(async () => {
    const code = `<!-- HTML -->\n${html}\n\n/* CSS */\n${css}`
    await navigator.clipboard.writeText(code)
    addLog('success', 'Código copiado para a área de transferência')
  }, [html, css, addLog])

  const handleToggleHint = useCallback(() => {
    setShowHint((v) => !v)
  }, [])

  const handleToggleSolution = useCallback(() => {
    setShowSolution((v) => !v)
  }, [])

  const handleToggleExpand = useCallback(() => {
    setPreviewExpanded((v) => !v)
  }, [])

  const previewKey = useMemo(() => html + css, [html, css])

  return (
    <div className="lab-container">
      {/* Toolbar */}
      <LabToolbar
        onExecute={handleExecute}
        onReset={handleReset}
        onToggleHint={handleToggleHint}
        onToggleSolution={handleToggleSolution}
        onCopyCode={handleCopy}
        showHint={showHint}
        showSolution={showSolution}
        hasHint={!!lab?.hint}
        hasSolution={!!lab?.solutionHtml || !!lab?.solutionCss}
        executed={executed}
      />

      {/* Main Content */}
      <div className="lab-main">
        {/* Editor Panel */}
        <div className={`lab-editor-panel ${previewExpanded ? 'lab-editor-panel-collapsed' : ''}`}>
          {/* Editor Tabs */}
          <div className="lab-editor-tabs">
            <button
              className={`lab-editor-tab ${activeEditor === 'html' ? 'lab-editor-tab-active' : ''}`}
              onClick={() => setActiveEditor('html')}
            >
              <span className="lab-editor-tab-icon lab-editor-tab-html">&lt;/&gt;</span>
              index.html
            </button>
            <button
              className={`lab-editor-tab ${activeEditor === 'css' ? 'lab-editor-tab-active' : ''}`}
              onClick={() => setActiveEditor('css')}
            >
              <span className="lab-editor-tab-icon lab-editor-tab-css">#</span>
              styles.css
            </button>
          </div>

          {/* Editor Content */}
          <div className="lab-editor-area">
            <div style={{ display: activeEditor === 'html' ? 'block' : 'none' }}>
              <CodeEditor
                value={html}
                onChange={setHtml}
                language="html"
                placeholder="<!-- Escreva seu HTML aqui -->"
              />
            </div>
            <div style={{ display: activeEditor === 'css' ? 'block' : 'none' }}>
              <CodeEditor
                value={css}
                onChange={setCss}
                language="css"
                placeholder="/* Escreva seu CSS aqui */"
              />
            </div>
          </div>

          {/* Solution Overlay */}
          {showSolution && (lab?.solutionHtml || lab?.solutionCss) && (
            <div className="lab-solution">
              <h4 className="lab-solution-title">Solução</h4>
              {lab.solutionHtml && (
                <div className="lab-solution-block">
                  <span className="lab-solution-label">HTML</span>
                  <pre className="lab-solution-code">
                    <code dangerouslySetInnerHTML={{ __html: highlightCode(formatHTML(lab.solutionHtml), 'html') }} />
                  </pre>
                </div>
              )}
              {lab.solutionCss && (
                <div className="lab-solution-block">
                  <span className="lab-solution-label">CSS</span>
                  <pre className="lab-solution-code">
                    <code dangerouslySetInnerHTML={{ __html: highlightCode(formatCSS(lab.solutionCss), 'css') }} />
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Preview Panel */}
        <div className={`lab-preview-panel ${previewExpanded ? 'lab-preview-panel-expanded' : ''}`}>
          <PreviewFrame
            html={html}
            css={css}
            key={previewKey}
            expanded={previewExpanded}
            onToggleExpand={handleToggleExpand}
          />
        </div>
      </div>

      {/* Console */}
      <LabConsole logs={logs} />

      {/* Info Panel (sidebar style) */}
      {lab && <InfoPanel lab={lab} />}
    </div>
  )
}
