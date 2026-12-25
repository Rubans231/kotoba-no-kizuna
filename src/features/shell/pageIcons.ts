import {
  Archive, ChartColumn, ClipboardCheck, FlaskConical, GraduationCap, Home, Layers, MessageCircle, Palette, BookMarked, Search,
  NotebookPen, Presentation, Settings, ShoppingBag, Users, Sparkles, SquarePen, User, Zap, BookOpen, Mountain,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { PageTab } from '../../data/pages';

const ICONS: Record<PageTab, LucideIcon> = {
  home: Home, add: SquarePen, browse: Search, decks: Layers, stats: ChartColumn, chat: MessageCircle, headmaster: GraduationCap,
  subjects: BookMarked, gacha: Sparkles, shop: ShoppingBag, settings: Settings, commissions: ClipboardCheck,
  profile: User, collection: Users, lecture: Presentation, homework: NotebookPen, stories: BookOpen, world: Mountain, abilities: Zap, studio: Palette, archive: Archive, sandbox: FlaskConical,
};
export const pageIcon = (tab: PageTab): LucideIcon => ICONS[tab];

/** Carries a page between the sidebar and the home page. */
export const DRAG_TAB = 'application/x-kotoba-tab';
