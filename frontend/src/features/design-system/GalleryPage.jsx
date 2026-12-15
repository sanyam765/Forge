import { useState } from 'react';
import {
  Bell,
  FolderKanban,
  Laptop,
  Moon,
  PanelRightOpen,
  Plus,
  Search,
  Sun,
  Trash2,
} from 'lucide-react';
import { useTheme } from '../../shared/theme/ThemeProvider';
import {
  Avatar,
  AvatarGroup,
  Badge,
  Button,
  Card,
  Drawer,
  EmptyState,
  Input,
  Skeleton,
  Tabs,
  useToast,
} from '../../shared/ui';
import styles from './GalleryPage.module.css';

const TOKENS = [
  { name: 'Canvas', token: '--bg-canvas', chip: styles.chipCanvas },
  { name: 'Subtle', token: '--bg-subtle', chip: styles.chipSubtle },
  { name: 'Surface 1', token: '--surface-1', chip: styles.chipSurface1 },
  { name: 'Surface 2', token: '--surface-2', chip: styles.chipSurface2 },
  { name: 'Surface 3', token: '--surface-3', chip: styles.chipSurface3 },
  { name: 'Accent Primary', token: '--accent-primary', chip: styles.chipAccent },
  { name: 'Status Success', token: '--status-success', chip: styles.chipSuccess },
  { name: 'Status Warning', token: '--status-warning', chip: styles.chipWarning },
  { name: 'Status Danger', token: '--status-danger', chip: styles.chipDanger },
];

export default function GalleryPage() {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const { pushToast } = useToast();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loadingBtn, setLoadingBtn] = useState(false);
  const [sampleInput, setSampleInput] = useState('');
  const [drawerNote, setDrawerNote] = useState('');

  const simulateSubmit = () => {
    setLoadingBtn(true);
    setTimeout(() => {
      setLoadingBtn(false);
      pushToast('Changes saved cleanly.', 'success');
    }, 900);
  };

  return (
    <div className={styles.galleryPage}>
      <header className={styles.header}>
        <div>
          <span className="eyebrow">Phase 0 · Foundation</span>
          <h1>Forge Design System &amp; Base Primitives</h1>
          <p>
            Neutral grayscale surfaces, single Cobalt accent, status-only semantic tokens, Inter +
            JetBrains Mono type scale, and keyboard-accessible primitives.
          </p>
        </div>

        <div className={styles.themeSwitcher} role="group" aria-label="Theme selection">
          <Button
            size="sm"
            variant={theme === 'light' ? 'primary' : 'secondary'}
            onClick={() => setTheme('light')}
          >
            <Sun size={14} /> Light
          </Button>
          <Button
            size="sm"
            variant={theme === 'dark' ? 'primary' : 'secondary'}
            onClick={() => setTheme('dark')}
          >
            <Moon size={14} /> Dark
          </Button>
          <Button
            size="sm"
            variant={theme === 'system' ? 'primary' : 'secondary'}
            onClick={() => setTheme('system')}
          >
            <Laptop size={14} /> System ({resolvedTheme})
          </Button>
        </div>
      </header>

      {/* 1. Tokens */}
      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>Tokens &amp; Surfaces</h2>
          <p>Single source of truth in tokens.css — switch Light / Dark above to verify contrast.</p>
        </div>
        <div className={styles.swatchGrid}>
          {TOKENS.map((t) => (
            <div key={t.token} className={styles.swatch}>
              <div className={[styles.swatchChip, t.chip].join(' ')} />
              <div className={styles.swatchMeta}>
                <strong>{t.name}</strong>
                <code>{t.token}</code>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 2. Buttons & Badges */}
      <div className={styles.grid2}>
        <Card>
          <div className={styles.stack}>
            <div className={styles.sectionHead}>
              <h2>Button</h2>
              <p>Variants, sizes, disabled state, and non-double-submit loading spinner.</p>
            </div>
            <div className={styles.row}>
              <Button variant="primary" size="sm">
                <Plus size={14} /> Primary
              </Button>
              <Button variant="secondary" size="sm">
                Secondary
              </Button>
              <Button variant="ghost" size="sm">
                Ghost
              </Button>
              <Button variant="danger" size="sm">
                <Trash2 size={14} /> Danger
              </Button>
            </div>
            <div className={styles.row}>
              <Button loading={loadingBtn} onClick={simulateSubmit}>
                {loadingBtn ? 'Saving...' : 'Test In-Flight Spinner'}
              </Button>
              <Button disabled variant="secondary">
                Disabled
              </Button>
            </div>
          </div>
        </Card>

        <Card>
          <div className={styles.stack}>
            <div className={styles.sectionHead}>
              <h2>Badge &amp; Avatar</h2>
              <p>Semantic status badges and avatar sizes / presence dots / overlapping group.</p>
            </div>
            <div className={styles.row}>
              <Badge variant="neutral">Neutral</Badge>
              <Badge variant="accent">Active Role</Badge>
              <Badge variant="success">Approved</Badge>
              <Badge variant="warning">In Review</Badge>
              <Badge variant="danger">Blocked</Badge>
              <Badge variant="info">Syncing</Badge>
            </div>
            <div className={styles.row}>
              <Avatar name="Alex Morgan" size="xs" />
              <Avatar name="Maya Lin" size="sm" status="online" />
              <Avatar name="Jordan Rivera" size="md" status="busy" />
              <Avatar name="Forge Admin" size="lg" status="offline" />
              <AvatarGroup>
                <Avatar name="Alex Morgan" size="sm" />
                <Avatar name="Maya Lin" size="sm" />
                <Avatar name="Jordan Rivera" size="sm" />
              </AvatarGroup>
            </div>
          </div>
        </Card>
      </div>

      {/* 3. Inputs */}
      <Card>
        <div className={styles.stack}>
          <div className={styles.sectionHead}>
            <h2>Input</h2>
            <p>Accessible labels, leading icons, validation alert state, and multiline textarea.</p>
          </div>
          <div className={styles.grid2}>
            <Input
              label="Search workspace"
              placeholder="Filter tasks, files, or teammates..."
              icon={Search}
              value={sampleInput}
              onChange={(e) => setSampleInput(e.target.value)}
              hint="Press Ctrl+K anywhere in the app to open command palette (Phase 1)."
            />
            <Input
              label="Repository URL"
              defaultValue="invalid-url"
              error="Enter a valid https://github.com/owner/repo URL."
            />
          </div>
          <Input
            label="Task Acceptance Notes"
            multiline
            rows={2}
            placeholder="Describe concrete acceptance criteria..."
          />
        </div>
      </Card>

      {/* 4. Tabs, Drawer & Toast */}
      <div className={styles.grid2}>
        <Card>
          <div className={styles.stack}>
            <div className={styles.sectionHead}>
              <h2>Tabs (Keyboard Accessible)</h2>
              <p>Focus a tab and use ArrowLeft, ArrowRight, Home, or End.</p>
            </div>
            <Tabs
              ariaLabel="Sample project tabs"
              items={[
                {
                  value: 'overview',
                  label: 'Overview',
                  content: (
                    <p className="field-hint">
                      Project brief summary, repository link, and active milestone dates.
                    </p>
                  ),
                },
                {
                  value: 'board',
                  label: 'Board',
                  content: (
                    <p className="field-hint">
                      Compact Kanban cards with status filters and accessible card movement.
                    </p>
                  ),
                },
                {
                  value: 'code',
                  label: 'Code',
                  content: (
                    <p className="field-hint">
                      Monaco + Yjs collaborative editor integrated directly in the project shell.
                    </p>
                  ),
                },
              ]}
            />
          </div>
        </Card>

        <Card>
          <div className={styles.stack}>
            <div className={styles.sectionHead}>
              <h2>Drawer &amp; Toast Feedback</h2>
              <p>Right-side slide-over detail drawer and non-blocking live-region toasts.</p>
            </div>
            <div className={styles.row}>
              <Button variant="secondary" onClick={() => setDrawerOpen(true)}>
                <PanelRightOpen size={15} /> Open Task Drawer
              </Button>
              <Button variant="secondary" onClick={() => pushToast('Task moved to In Review.', 'info')}>
                <Bell size={15} /> Info Toast
              </Button>
              <Button variant="secondary" onClick={() => pushToast('Approved task (+10 pts).', 'success')}>
                Success Toast
              </Button>
              <Button
                variant="secondary"
                onClick={() => pushToast('Version conflict — refreshed board.', 'danger')}
              >
                Danger Toast
              </Button>
            </div>
          </div>
        </Card>
      </div>

      {/* 5. EmptyState & Skeleton */}
      <div className={styles.grid2}>
        <EmptyState
          icon={FolderKanban}
          title="No tasks assigned yet"
          description="Create your first task or pick up an open issue from the backlog to start building."
          actions={
            <Button size="sm" onClick={() => pushToast('Task creation opens in Phase 3.', 'info')}>
              <Plus size={14} /> Create Task
            </Button>
          }
        />

        <Card>
          <div className={styles.stack}>
            <div className={styles.sectionHead}>
              <h2>Skeleton Loaders</h2>
              <p>Zero-CLS loading placeholders with pure CSS presets (no inline dimensions).</p>
            </div>
            <div className={styles.row}>
              <Skeleton variant="avatar" />
              <Skeleton size="sm" />
            </div>
            <Skeleton size="md" />
            <Skeleton size="lg" />
          </div>
        </Card>
      </div>

      <Drawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        kicker="TASK DETAIL · ENG-42"
        title="Implement optimistic Kanban column move"
        description="Assigned to Maya Lin · Target file: src/features/board/TaskCard.jsx"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDrawerOpen(false)}>
              Close
            </Button>
            <Button
              onClick={() => {
                setDrawerOpen(false);
                pushToast('Drawer action saved.', 'success');
              }}
            >
              Approve Task
            </Button>
          </>
        }
      >
        <div className={styles.row}>
          <Badge variant="warning">In Review</Badge>
          <Badge variant="neutral">High Priority</Badge>
        </div>
        <Input
          label="Review Note"
          multiline
          rows={3}
          placeholder="Add review feedback before approving..."
          value={drawerNote}
          onChange={(e) => setDrawerNote(e.target.value)}
        />
      </Drawer>
    </div>
  );
}
