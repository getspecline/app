// App primitives
export { Avatar, pixelAvatar } from "./app/Avatar";
export { Inbox, NotificationItem, notificationText } from "./app/Inbox";
export { Menu } from "./app/Menu";
export { AgentMark, ago, Button, CommentCount, daysUntil, type DocKind, DocKindBadge, type DocStatus, DueBadge, dueText, Empty, Field, formatDate, KIND_LABEL, LiveActivity, Loading, Mark, PageHead, type Priority, PRIORITY_LABEL, PriorityBadge, Problem, Segmented, STATUS_LABEL, StatusPill, Tag, TagChip, usedAgo } from "./app/primitives";
export { Select, type SelectOption } from "./app/Select";
export { type TabItem, Tabs } from "./app/Tabs";
export { TopBar } from "./app/TopBar";
export { AuthLayout } from "./app/AuthLayout";
export { CopyField } from "./app/Copy";
export { ConfirmDialog, Dialog } from "./app/Dialog";
export { EditableText } from "./app/EditableText";

// Spec components
export { Diagram } from "./spec/diagrams/Diagram";
export { Markdown } from "./spec/Markdown";
export { type OpenQuestion, openQuestions } from "./spec/open-questions";
export { InstructionsView, PartsRow, RejectDialog, RequestReviewDialog, ReviewBanner, type ReviewThread, SectionTabs, SectionView, SpecFooter, SpecHero, type SpecMove, StatusMenu } from "./spec/SpecPage";
export { Stepper } from "./spec/Stepper";
export { ActivityBar, markWords, PassNote, PassView, PlannedTab, RewriteBar, type TabMark, tabMark, Timeline } from "./spec/Writing";
export { Viewer } from "./spec/Viewer";
export { Showcase } from "./showcase/Showcase";

// Comments
export { CommentTools, Commentable } from "./comments/Commentable";
export { type CommentActions, MentionPeople } from "./comments/Thread";
