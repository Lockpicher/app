import React, { useEffect, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import {
  Bold,
  Italic,
  Underline,
  Highlighter,
  Strikethrough,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListChecks,
  Quote,
  Minus,
  Table2,
  ListTree,
  Maximize2,
  Minimize2,
  PanelTop,
  BookOpen,
  MoveHorizontal,
} from 'lucide-react';

const commands = [
  ['Título 1', Heading1, (e: Editor) => e.chain().focus().toggleHeading({ level: 1 }).run()],
  ['Título 2', Heading2, (e: Editor) => e.chain().focus().toggleHeading({ level: 2 }).run()],
  ['Título 3', Heading3, (e: Editor) => e.chain().focus().toggleHeading({ level: 3 }).run()],
  ['Lista', List, (e: Editor) => e.chain().focus().toggleBulletList().run()],
  ['Tareas', ListChecks, (e: Editor) => e.chain().focus().toggleTaskList().run()],
  ['Cita', Quote, (e: Editor) => e.chain().focus().toggleBlockquote().run()],
  [
    'Tabla',
    Table2,
    (e: Editor) => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
  ],
  ['Separador', Minus, (e: Editor) => e.chain().focus().setHorizontalRule().run()],
] as const;
const styles = [
  ['Negrita', Bold, (e: Editor) => e.chain().focus().toggleBold().run()],
  ['Cursiva', Italic, (e: Editor) => e.chain().focus().toggleItalic().run()],
  ['Subrayar', Underline, (e: Editor) => e.chain().focus().toggleUnderline().run()],
  ['Tachar', Strikethrough, (e: Editor) => e.chain().focus().toggleStrike().run()],
  ['Resaltar', Highlighter, (e: Editor) => e.chain().focus().toggleHighlight().run()],
] as const;
export function SelectionTools({ editor }: { editor: Editor }) {
  const [pos, setPos] = useState<{ x: number; y: number; from: number; to: number; query: string } | null>(
    null,
  );
  const [index, setIndex] = useState(0);
  const matches = commands.filter(([name]) =>
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .includes(pos?.query || ''),
  );
  function execute(i: number) {
    if (!pos || !matches[i]) return;
    editor.chain().focus().deleteRange({ from: pos.from, to: pos.to }).run();
    matches[i][2](editor);
    setPos(null);
  }
  useEffect(() => {
    const hide = () => setPos(null);
    const detect = () => {
      const { empty, $from, from } = editor.state.selection;
      if (!editor.isFocused || !empty || !$from.parent.isTextblock || $from.parentOffset > 24) return hide();
      const text = $from.parent.textBetween(0, $from.parentOffset);
      if (!/^\/[a-zA-ZáéíóúÁÉÍÓÚ ]*$/.test(text)) return hide();
      const r = editor.view.coordsAtPos(from);
      setIndex(0);
      setPos({
        x: Math.max(8, Math.min(r.left, window.innerWidth - 230)),
        y: r.bottom + 290 > window.innerHeight ? Math.max(8, r.top - 280) : r.bottom + 6,
        from: from - text.length,
        to: from,
        query: text
          .slice(1)
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, ''),
      });
    };
    editor.on('update', detect).on('selectionUpdate', hide).on('blur', hide);
    window.addEventListener('resize', hide);
    const scroller = editor.view.dom.closest('.writing-scroll');
    scroller?.addEventListener('scroll', hide);
    return () => {
      editor.off('update', detect).off('selectionUpdate', hide).off('blur', hide);
      window.removeEventListener('resize', hide);
      scroller?.removeEventListener('scroll', hide);
    };
  }, [editor]);
  useEffect(() => {
    if (!pos || !matches.length) return;
    const key = (e: KeyboardEvent) => {
      if (e.isComposing || !['Escape', 'ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') setPos(null);
      else if (e.key === 'Enter') execute(index);
      else setIndex((index + (e.key === 'ArrowUp' ? -1 : 1) + matches.length) % matches.length);
    };
    const el = editor.view.dom;
    el.addEventListener('keydown', key, true);
    return () => el.removeEventListener('keydown', key, true);
  }, [pos, index]);
  return (
    <>
      <BubbleMenu editor={editor} className="writing-bubble" options={{ placement: 'top', offset: 10 }}>
        {styles.map(([title, Icon, apply]) => (
          <button
            type="button"
            key={title}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => apply(editor)}
            title={title}
          >
            <Icon />
          </button>
        ))}
      </BubbleMenu>
      {pos && matches.length > 0 && (
        <div className="writing-commands" style={{ left: pos.x, top: pos.y }}>
          {matches.map(([title, Icon], i) => (
            <button
              key={title}
              data-active={index === i}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execute(i)}
            >
              <Icon />
              {title}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
export function EditorTools({
  editor,
  zen,
  toggleZen,
  expanded,
  toggleExpanded,
  wide,
  toggleWidth,
}: {
  editor: Editor;
  zen: boolean;
  toggleZen: () => void;
  expanded: boolean;
  toggleExpanded: () => void;
  wide: boolean;
  toggleWidth: () => void;
}) {
  const [toc, setToc] = useState<{ text: string; pos: number; level: number }[] | null>(null);
  function sections() {
    const items: NonNullable<typeof toc> = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'heading')
        items.push({ text: node.textContent || 'Sin título', pos: pos + 1, level: node.attrs.level });
    });
    return items;
  }
  useEffect(() => {
    const close = () => setToc(null);
    editor.on('update', close);
    return () => {
      editor.off('update', close);
    };
  }, [editor]);
  return (
    <div className="writing-tools">
      <button title="Formato, tareas y adjuntos" aria-expanded={expanded} onClick={toggleExpanded}>
        <PanelTop />
        <span>Formato</span>
      </button>
      <button title="Índice de la nota" aria-expanded={!!toc} onClick={() => setToc(toc ? null : sections())}>
        <ListTree />
        <span>Índice</span>
      </button>
      <button title={wide ? 'Ancho de lectura' : 'Ancho completo'} onClick={toggleWidth}>
        {wide ? <BookOpen /> : <MoveHorizontal />}
      </button>
      <button
        title={zen ? 'Salir de concentración (Esc)' : 'Modo concentración'}
        aria-pressed={zen}
        onClick={toggleZen}
      >
        {zen ? <Minimize2 /> : <Maximize2 />}
        <span>{zen ? 'Salir' : 'Concentración'}</span>
      </button>
      {toc && (
        <div className="writing-toc">
          {toc.length ? (
            toc.map((item) => (
              <button
                key={item.pos}
                style={{ paddingLeft: item.level * 12 }}
                onClick={() => {
                  editor.chain().focus().setTextSelection(item.pos).scrollIntoView().run();
                  setToc(null);
                }}
              >
                {item.text}
              </button>
            ))
          ) : (
            <p>Usa /título en una línea vacía para crear secciones.</p>
          )}
        </div>
      )}
    </div>
  );
}
