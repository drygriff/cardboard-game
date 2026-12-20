import {
  Tags,
  SkipBack,
  SkipForward,
  Repeat2,
  Diamond,
  DiamondPlus,
  MousePointerSquareDashed,
  Eye,
  ChevronsLeft,
  Zap,
  UnfoldHorizontal,
  Hexagon,
  Ruler,
  Clapperboard,
  Play,
  Pause,
  Pipette,
  Magnet,
  Users,
  Volume2,
  VolumeX,
  Settings,
  Plus,
  Scan,
  CircleHelp,
  Eraser,
  X,
  Pencil,
  Undo2,
  Redo2,
  RectangleHorizontal,
  Circle,
  PenTool,
  Slash,
  PenLine,
  Scissors,
  Box,
  FoldVertical,
  Trash2,
  Grid2x2,
  Minus,
  ArrowRight,
  Copy,
  Check,
  Pin,
  Hand,
  FolderOpen,
  Save,
  MousePointer2,
  Paintbrush,
  FlipVertical2,
  ChevronDown,
  FilePlus2,
} from 'lucide'
const shapes = {
  tags: Tags,
  prev: SkipBack,
  next: SkipForward,
  loop: Repeat2,
  key: Diamond,
  addKey: DiamondPlus,
  multi: MousePointerSquareDashed,
  eye: Eye,
  rewind: ChevronsLeft,
  powered: Zap,
  joint: UnfoldHorizontal,
  regular: Hexagon,
  wrap: Ruler,
  animate: Clapperboard,
  play: Play,
  pause: Pause,
  dropper: Pipette,
  smart: Magnet,
  users: Users,
  sound: Volume2,
  mute: VolumeX,
  settings: Settings,
  plus: Plus,
  home: Scan,
  help: CircleHelp,
  erase: Eraser,
  close: X,
  edit: Pencil,
  undo: Undo2,
  redo: Redo2,
  rect: RectangleHorizontal,
  oval: Circle,
  poly: PenTool,
  line: Slash,
  free: PenLine,
  cut: Scissors,
  box: Box,
  fold: FoldVertical,
  delete: Trash2,
  grid: Grid2x2,
  minus: Minus,
  arrow: ArrowRight,
  copy: Copy,
  check: Check,
  pin: Pin,
  grab: Hand,
  folder: FolderOpen,
  save: Save,
  base: MousePointer2,
  ink: Paintbrush,
  flip: FlipVertical2,
  down: ChevronDown,
  new: FilePlus2,
}
export const icon = (name) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  shapes[name]
    .map(
      ([tag, attrs]) =>
        '<' +
        tag +
        ' ' +
        Object.entries(attrs)
          .map(([k, v]) => k + '="' + v + '"')
          .join(' ') +
        '/>',
    )
    .join('') +
  '</svg>'
export const $ = (s) => document.querySelector(s)
export const icons = (el) =>
  el.querySelectorAll('[data-icon]').forEach((b) => b.insertAdjacentHTML('afterbegin', icon(b.dataset.icon)))
export function toast(msg) {
  $('#toast').textContent = msg
  $('#toast').hidden = false
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => ($('#toast').hidden = true), 3300)
}
