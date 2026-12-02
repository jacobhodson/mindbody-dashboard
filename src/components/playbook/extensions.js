import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Placeholder from '@tiptap/extension-placeholder';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableHeader from '@tiptap/extension-table-header';
import TableCell from '@tiptap/extension-table-cell';
import { Embed } from './embedNode.js';

/**
 * The playbook page schema. Shared by the editor, the read-only view and
 * scripts/import-notion-playbook.mjs (Node), so imported content always
 * matches what the editor can render — keep it free of browser-only code.
 */
export function playbookExtensions({ editable = false, placeholder } = {}) {
  return [
    StarterKit.configure({ heading: { levels: [2, 3] } }),
    Underline,
    Link.configure({ openOnClick: !editable, autolink: true, HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' } }),
    Image,
    TaskList,
    TaskItem.configure({ nested: true }),
    Table.configure({ resizable: false }),
    TableRow,
    TableHeader,
    TableCell,
    Embed,
    ...(editable && placeholder ? [Placeholder.configure({ placeholder })] : []),
  ];
}
