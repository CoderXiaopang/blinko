import { useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import { Checkbox, Chip } from '@heroui/react';
import { RootStore } from '@/store';
import { PRIORITY_META, TODO_STATUSES, TodoItem, TodoStatus, TodoStore, groupForList } from '@/store/todoStore';
import { Icon } from '@/components/Common/Iconify/icons';
import { showTaskEditor } from './TaskEditor';

const store = () => RootStore.Get(TodoStore);

export const DueLabel = ({ item }: { item: TodoItem }) => {
  const { t } = useTranslation();
  if (!item.dueAt) return null;
  const due = dayjs(item.dueAt);
  const today = dayjs().startOf('day');
  const overdue = item.status !== 'done' && due.isBefore(item.allDay ? today : dayjs());
  let text = due.isSame(today, 'day') ? t('today') : due.isSame(today.add(1, 'day'), 'day') ? t('tomorrow') : due.format(due.year() === today.year() ? 'MM-DD' : 'YYYY-MM-DD');
  if (!item.allDay) text += ' ' + due.format('HH:mm');
  return (
    <span className={`flex items-center gap-1 text-xs ${overdue ? 'text-red-500' : 'text-desc'}`}>
      <Icon icon="solar:calendar-linear" width={12} />
      {text}
    </span>
  );
};

const TaskMeta = ({ item }: { item: TodoItem }) => (
  <div className="flex flex-wrap items-center gap-2">
    {item.priority > 0 && <Icon icon={PRIORITY_META[item.priority]!.icon} className={PRIORITY_META[item.priority]!.color} width={13} />}
    <DueLabel item={item} />
    {item.notebook && (
      <span className="flex items-center gap-1 text-xs text-desc">
        <Icon icon="hugeicons:note" width={12} />
        {item.notebook.name}
      </span>
    )}
    {item.description.trim() && <Icon icon="hugeicons:menu-02" width={12} className="text-desc" />}
  </div>
);

export const TaskRow = observer(({ item }: { item: TodoItem }) => (
  <div
    className="group flex items-start gap-2 rounded-xl px-3 py-2 hover:bg-hover cursor-pointer transition-colors"
    onClick={() => showTaskEditor(item)}
  >
    <div onClick={(e) => e.stopPropagation()} className="pt-0.5">
      <Checkbox size="sm" radius="full" isSelected={item.status === 'done'} onValueChange={() => store().toggleDone(item)} />
    </div>
    <div className="min-w-0 flex-1">
      <div className={`flex items-center gap-2 text-sm ${item.status === 'done' ? 'line-through text-desc' : ''}`}>
        <span className="truncate">{item.title}</span>
        {item.status === 'doing' && (
          <Chip size="sm" variant="flat" color="warning" className="h-5">
            <StatusText status="doing" />
          </Chip>
        )}
      </div>
      <TaskMeta item={item} />
    </div>
  </div>
));

const StatusText = ({ status }: { status: TodoStatus }) => {
  const { t } = useTranslation();
  return <>{t(`status-${status}`)}</>;
};

const Section = ({ title, items, tone, defaultOpen = true }: { title: string; items: TodoItem[]; tone?: string; defaultOpen?: boolean }) => {
  const [open, setOpen] = useState(defaultOpen);
  if (!items.length) return null;
  return (
    <div className="mb-3">
      <div className="flex items-center gap-1 px-2 py-1 text-xs font-bold text-desc cursor-pointer select-none" onClick={() => setOpen(!open)}>
        <Icon icon="mingcute:right-fill" width={14} className={`transition-transform ${open ? 'rotate-90' : ''}`} />
        <span className={tone}>{title}</span>
        <span className="ml-1 opacity-70">{items.length}</span>
      </div>
      {open && items.map((item) => <TaskRow key={item.id} item={item} />)}
    </div>
  );
};

export const TaskListView = observer(() => {
  const { t } = useTranslation();
  const groups = useMemo(() => groupForList(store().filtered), [store().filtered]);
  return (
    <div className="max-w-[860px]">
      <Section title={t('overdue')} items={groups.overdue} tone="text-red-500" />
      <Section title={t('today')} items={groups.today} />
      <Section title={t('upcoming')} items={groups.upcoming} />
      <Section title={t('someday')} items={groups.someday} />
      <Section title={t('status-done')} items={groups.done} defaultOpen={false} />
    </div>
  );
});

/* ---------------- Kanban ---------------- */

const COLUMN_TONE: Record<TodoStatus, string> = { todo: 'bg-default-400', doing: 'bg-amber-500', done: 'bg-green-500' };

export const TaskBoardView = observer(() => {
  const { t } = useTranslation();
  const [dragId, setDragId] = useState<number | null>(null);
  const [over, setOver] = useState<{ status: TodoStatus; index: number } | null>(null);

  const drop = (status: TodoStatus) => {
    if (dragId == null || !over) return;
    const ids = store().byStatus(status).map((x) => x.id).filter((id) => id !== dragId);
    ids.splice(Math.min(over.index, ids.length), 0, dragId);
    store().reorderColumn(status, ids);
    setDragId(null);
    setOver(null);
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-start">
      {TODO_STATUSES.map((status) => {
        const items = store().byStatus(status);
        return (
          <div
            key={status}
            className={`rounded-2xl bg-sencondbackground p-2 min-h-[200px] transition-shadow ${over?.status === status ? 'ring-2 ring-primary/60' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              if (over?.status !== status) setOver({ status, index: items.length });
            }}
            onDrop={(e) => {
              e.preventDefault();
              drop(status);
            }}
          >
            <div className="flex items-center gap-2 px-2 py-1 mb-1">
              <span className={`w-2 h-2 rounded-full ${COLUMN_TONE[status]}`} />
              <span className="text-sm font-bold">{t(`status-${status}`)}</span>
              <span className="text-xs text-desc">{items.length}</span>
              <Icon
                icon="mingcute:add-line"
                width={16}
                className="ml-auto cursor-pointer text-desc hover:text-primary"
                onClick={() => showTaskEditor(undefined, { status })}
              />
            </div>
            <div className="flex flex-col gap-2">
              {items.map((item, index) => (
                <div key={item.id}>
                  {over?.status === status && over.index === index && dragId !== item.id && <div className="h-1 rounded bg-primary/60 mb-1" />}
                  <div
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'move';
                      setDragId(item.id);
                    }}
                    onDragEnd={() => {
                      setDragId(null);
                      setOver(null);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      const idx = e.clientY < rect.top + rect.height / 2 ? index : index + 1;
                      if (over?.status !== status || over.index !== idx) setOver({ status, index: idx });
                    }}
                    onClick={() => showTaskEditor(item)}
                    className={`rounded-xl bg-background p-3 shadow-sm cursor-grab active:cursor-grabbing hover:shadow-md transition ${dragId === item.id ? 'opacity-40' : ''}`}
                  >
                    <div className={`text-sm mb-1 ${status === 'done' ? 'line-through text-desc' : ''}`}>{item.title}</div>
                    <TaskMeta item={item} />
                  </div>
                </div>
              ))}
              {over?.status === status && over.index >= items.length && dragId != null && <div className="h-1 rounded bg-primary/60" />}
            </div>
          </div>
        );
      })}
    </div>
  );
});

/* ---------------- Calendar ---------------- */

export const TaskCalendarView = observer(() => {
  const { t, i18n } = useTranslation();
  const month = dayjs(store().calendarMonth);
  // weeks start on Monday
  const first = month.startOf('month');
  const start = first.subtract((first.day() + 6) % 7, 'day');
  const days = Array.from({ length: 42 }, (_, i) => start.add(i, 'day'));
  const today = dayjs();
  const [dragId, setDragId] = useState<number | null>(null);

  const byDay = useMemo(() => {
    const map = new Map<string, TodoItem[]>();
    for (const item of store().filtered) {
      if (!item.dueAt) continue;
      const key = dayjs(item.dueAt).format('YYYY-MM-DD');
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(item);
    }
    for (const list of map.values()) list.sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || b.priority - a.priority);
    return map;
  }, [store().filtered]);

  const undated = store().filtered.filter((x) => !x.dueAt && x.status !== 'done');

  const moveTo = (day: dayjs.Dayjs) => {
    const item = store().items.find((x) => x.id === dragId);
    setDragId(null);
    if (!item) return;
    const base = item.dueAt ? dayjs(item.dueAt) : day.hour(12);
    const due = day.hour(base.hour()).minute(base.minute()).second(0);
    store().update(item.id, { dueAt: due.toDate(), allDay: item.dueAt ? item.allDay : true });
  };

  const fmt = new Intl.DateTimeFormat(i18n.language, { weekday: 'short' });
  const weekdays = Array.from({ length: 7 }, (_, i) => fmt.format(start.add(i, 'day').toDate()));

  return (
    <div className="flex flex-col lg:flex-row gap-3">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-2">
          <span className="text-lg font-bold">{month.format('YYYY-MM')}</span>
          <Icon icon="mingcute:left-line" width={20} className="cursor-pointer hover:text-primary" onClick={() => store().shiftMonth(-1)} />
          <Icon icon="mingcute:right-line" width={20} className="cursor-pointer hover:text-primary" onClick={() => store().shiftMonth(1)} />
          <span className="text-xs text-desc cursor-pointer hover:text-primary" onClick={() => store().goToday()}>
            {t('today')}
          </span>
        </div>
        <div className="grid grid-cols-7 gap-px rounded-2xl overflow-hidden bg-default-200/60">
          {weekdays.map((w) => (
            <div key={w} className="bg-sencondbackground text-center text-xs text-desc py-1">
              {w}
            </div>
          ))}
          {days.map((day) => {
            const key = day.format('YYYY-MM-DD');
            const items = byDay.get(key) ?? [];
            const inMonth = day.month() === month.month();
            const isToday = day.isSame(today, 'day');
            return (
              <div
                key={key}
                className={`bg-background min-h-[96px] p-1 flex flex-col gap-0.5 ${inMonth ? '' : 'opacity-50'}`}
                onDoubleClick={() => showTaskEditor(undefined, { dueAt: day.hour(12).toDate(), allDay: true })}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  moveTo(day);
                }}
              >
                <div className="flex justify-end">
                  <span className={`text-xs w-5 h-5 flex items-center justify-center rounded-full ${isToday ? 'bg-primary text-primary-foreground font-bold' : 'text-desc'}`}>
                    {day.date()}
                  </span>
                </div>
                {items.slice(0, 4).map((item) => (
                  <div
                    key={item.id}
                    draggable
                    onDragStart={() => setDragId(item.id)}
                    onClick={() => showTaskEditor(item)}
                    title={item.title}
                    className={`truncate rounded px-1 text-[11px] leading-5 cursor-pointer ${
                      item.status === 'done' ? 'line-through text-desc bg-default-100' : item.priority >= 3 ? 'bg-red-500/15' : item.priority === 2 ? 'bg-amber-500/15' : 'bg-primary/10'
                    }`}
                  >
                    {!item.allDay && <span className="opacity-70 mr-1">{dayjs(item.dueAt).format('HH:mm')}</span>}
                    {item.title}
                  </div>
                ))}
                {items.length > 4 && <div className="text-[11px] text-desc px-1">+{items.length - 4}</div>}
              </div>
            );
          })}
        </div>
        <div className="text-xs text-desc mt-2">{t('calendar-hint')}</div>
      </div>
      <div className="lg:w-[240px] shrink-0">
        <div className="text-xs font-bold text-desc px-2 py-1">
          {t('no-date')} <span className="opacity-70">{undated.length}</span>
        </div>
        {undated.map((item) => (
          <div key={item.id} draggable onDragStart={() => setDragId(item.id)}>
            <TaskRow item={item} />
          </div>
        ))}
      </div>
    </div>
  );
});
