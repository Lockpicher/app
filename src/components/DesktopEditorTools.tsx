import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Editor } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import { Bold, Italic, Underline, Highlighter, ListTree, Scan, Minimize2, MoveHorizontal, PanelTop } from 'lucide-react';
import './editorDesktop.css';

const commands = [
  ['Título 1', (editor: Editor) => editor.chain().focus().toggleHeading({level: 1}).run()],
  ['Título 2', (editor: Editor) => editor.chain().focus().toggleHeading({level: 2}).run()],
  ['Título 3', (editor: Editor) => editor.chain().focus().toggleHeading({level: 3}).run()],
  ['Lista', (editor: Editor) => editor.chain().focus().toggleBulletList().run()],
  ['Tareas', (editor: Editor) => editor.chain().focus().toggleTaskList().run()],
  ['Cita', (editor: Editor) => editor.chain().focus().toggleBlockquote().run()],
  ['Tabla', (editor: Editor) => editor.chain().focus().insertTable({rows: 3, cols: 3, withHeaderRow: true}).run()],
] as const;
const normalize = (value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
type Slash = {from: number; to: number; left: number; top: number; query: string};

export function DesktopEditorSelection({editor}: {editor: Editor}) {
  const [slash, setSlash] = useState<Slash | null>(null);
  const [selected, setSelected] = useState(0);
  const matches = commands.filter(([label]) => normalize(label).includes(slash?.query || ''));

  useEffect(() => {
    function update() {
      const {empty, $from, from} = editor.state.selection;
      if (!editor.isFocused || !empty || $from.parent.type.name !== 'paragraph' || $from.parentOffset > 20) {
        setSlash(null);
        return;
      }
      const prefix = $from.parent.textBetween(0, $from.parentOffset);
      if (!/^\/[a-záéíóúñ0-9 ]*$/i.test(prefix)) {
        setSlash(null);
        return;
      }
      const rect = editor.view.coordsAtPos(from);
      setSelected(0);
      setSlash({
        from: from - prefix.length, to: from, query: normalize(prefix.slice(1)),
        left: Math.max(8, Math.min(rect.left, innerWidth - 230)),
        top: rect.bottom + 280 > innerHeight ? Math.max(8, rect.top - 265) : rect.bottom + 8,
      });
    }
    const hide = () => setSlash(null);
    editor.on('transaction', update).on('blur', hide);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      editor.off('transaction', update).off('blur', hide);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, [editor]);

  function run(index: number) {
    if (!slash || !matches[index]) return;
    const {from, to} = slash;
    if (!editor.state.doc.textBetween(from, to).startsWith('/')) return;
    editor.chain().focus().deleteRange({from, to}).run();
    matches[index][1](editor);
    setSlash(null);
  }
  useEffect(() => {
    if (!slash) return;
    const element = editor.view.dom;
    function onKey(event: KeyboardEvent) {
      if (event.isComposing) return;
      if (event.key === 'Escape') {
        setSlash(null);
      } else if (matches.length && event.key === 'Enter') {
        run(selected);
      } else if (matches.length && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
        setSelected((selected + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length);
      } else return;
      event.preventDefault();
      event.stopPropagation();
    }
    element.addEventListener('keydown', onKey, true);
    return () => element.removeEventListener('keydown', onKey, true);
  }, [editor, slash, selected, matches]);

  return <>
    <BubbleMenu editor={editor} className="d4-bubble" options={{placement: 'top', offset: 9}}>
      <button title="Negrita" onMouseDown={keepSelection} onClick={() => editor.chain().focus().toggleBold().run()}><Bold /></button>
      <button title="Cursiva" onMouseDown={keepSelection} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic /></button>
      <button title="Subrayar" onMouseDown={keepSelection} onClick={() => editor.chain().focus().toggleUnderline().run()}><Underline /></button>
      <button title="Resaltar" onMouseDown={keepSelection} onClick={() => editor.chain().focus().toggleHighlight().run()}><Highlighter /></button>
    </BubbleMenu>
    {slash && matches.length > 0 && createPortal(
      <div className="d4-commands" style={{top: slash.top, left: slash.left}} aria-label="Insertar bloque">
        {matches.map(([label], index) => <button key={label} data-selected={index === selected}
          onMouseDown={keepSelection} onClick={event => {event.stopPropagation(); run(index)}}>{label}</button>)}
      </div>, document.body,
    )}
  </>;
}

function keepSelection(event: React.MouseEvent) {
  event.preventDefault();
}

type Heading = {text: string; position: number; level: number};

type ToolbarProps = {
  editor: Editor; focus: boolean; wide: boolean; expanded: boolean;
  toggleFocus: () => void; toggleWide: () => void; toggleExpanded: () => void;
};
export function DesktopEditorToolbar(props: ToolbarProps) {
  const [outline, setOutline] = useState<Heading[] | null>(null);
  function toggleOutline() {
    if (outline) { setOutline(null); return }
    const headings: Heading[] = [];
    props.editor.state.doc.descendants((node, position) => {
      if (node.type.name === 'heading') headings.push({text: node.textContent || 'Sin título', position: position + 1, level: node.attrs.level});
    });
    setOutline(headings);
  }
  useEffect(() => {
    const close = () => setOutline(null);
    props.editor.on('update', close);
    return () => {props.editor.off('update', close)};
  }, [props.editor]);
  return <div className="d4-tools">
    <button title="Barra de formato" aria-expanded={props.expanded} onClick={props.toggleExpanded}><PanelTop /><span>Formato</span></button>
    <button title="Índice de la nota" aria-expanded={!!outline} onClick={toggleOutline}><ListTree /><span>Índice</span></button>
    <button title="Alternar ancho de lectura" aria-pressed={props.wide} onClick={props.toggleWide}><MoveHorizontal /></button>
    <button title={props.focus ? 'Salir de concentración (Esc)' : 'Modo concentración'} aria-pressed={props.focus} onClick={props.toggleFocus}>
      {props.focus ? <Minimize2 /> : <Scan />}<span>{props.focus ? 'Salir' : 'Concentración'}</span>
    </button>
    {outline && <div className="d4-outline">
      {outline.length ? outline.map(heading => <button key={heading.position} style={{paddingLeft: 8 + heading.level * 10}}
        onClick={() => {props.editor.chain().focus().setTextSelection(heading.position).scrollIntoView().run(); setOutline(null)}}>{heading.text}</button>)
        : <p>Agrega títulos para navegar por la nota.</p>}
    </div>}
  </div>;
}
