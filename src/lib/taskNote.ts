import type { JSONContent } from '@tiptap/core';
import type { AppNote } from './types';

export const newTaskNote: Partial<AppNote> = {
  title: 'Lista de tareas',
  note_type: 'tasks',
  content: '<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><div><p></p></div></li></ul>',
  plain_text: '',
  properties: { note_color: null },
};

// Repair only the alternating empty rows produced by the original starter template.
export function repairLegacyTaskNote(doc: JSONContent): JSONContent | null {
  const blocks = doc.content || [];
  if (blocks.some(block => block.type !== 'taskList'
    && !(block.type === 'paragraph' && !block.content?.length))) return null;

  const rows = blocks.flatMap(block => block.type === 'taskList' ? block.content || [] : []);
  const expected = ['', 'Primera tarea', '', 'Segunda tarea', '', 'Nueva tarea...', ''];
  if (rows.length !== expected.length) return null;
  const labels = rows.map(row => {
    if (row.type !== 'taskItem' || row.content?.some(paragraph => paragraph.type !== 'paragraph')) return null;
    const inline = row.content?.flatMap(paragraph => paragraph.content || []) || [];
    if (inline.some(node => node.type !== 'text')) return null;
    const label = inline.map(node => node.text || '').join('').trim();
    return !label && row.attrs?.checked ? null : label;
  });
  if (labels.some((label, index) => label !== expected[index])) return null;

  return {
    ...doc,
    content: [{ type: 'taskList', content: rows.filter((_, index) => expected[index] !== '') }],
  };
}
