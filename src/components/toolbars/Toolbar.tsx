import { Bomb, Copy, Expand, Flame, Focus, MousePointer2, Move, Redo2, Rotate3d, Ruler, Snowflake, Trash2, Undo2, type LucideIcon } from 'lucide-react'
import * as A from '@/app/actions'
import { TOOLS, useEditor, useSelection, type Tool } from '@/state/stores'
import { useT } from '@/localization'
import { IconButton } from '../ui'

const ICON: Record<Tool, LucideIcon> = { select: MousePointer2, move: Move, rotate: Rotate3d, scale: Expand, explode: Bomb, heat: Flame, cool: Snowflake, measure: Ruler }
export function Toolbar() {
  const { t } = useT(), tool = useEditor(s => s.tool), undo = useEditor(s => s.canUndo), redo = useEditor(s => s.canRedo), sel = useSelection(s => s.id), placing = useEditor(s => !!s.place)
  return <div className="toolbar" role="toolbar" aria-label={t('menu.tools')}>
    {TOOLS.map((k, i) => <IconButton key={k} icon={ICON[k]} label={t(`tool.${k}`)} hint={String(i + 1)} on={!placing && tool === k} onClick={() => A.setTool(k)} />)}
    <hr />
    <IconButton icon={Copy} label={t('edit.duplicate')} hint="Ctrl+D" disabled={sel === null} onClick={A.duplicateSelected} />
    <IconButton icon={Trash2} label={t('edit.delete')} hint="Del" disabled={sel === null} onClick={A.deleteSelected} />
    <IconButton icon={Focus} label={t('edit.focus')} hint="F" disabled={sel === null} onClick={A.focusSelected} />
    <hr />
    <IconButton icon={Undo2} label={t('edit.undo')} hint="Ctrl+Z" disabled={!undo} onClick={() => void A.undo()} />
    <IconButton icon={Redo2} label={t('edit.redo')} hint="Ctrl+Y" disabled={!redo} onClick={() => void A.redo()} />
  </div>
}
