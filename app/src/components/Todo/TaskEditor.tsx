import { useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import { Button, Input, Select, SelectItem, Switch, Textarea } from '@heroui/react';
import { RootStore } from '@/store';
import { DialogStore } from '@/store/module/Dialog';
import { NotebookStore } from '@/store/notebookStore';
import { PRIORITY_META, TODO_STATUSES, TodoDraft, TodoItem, TodoStatus, TodoStore } from '@/store/todoStore';
import { showTipsDialog } from '@/components/Common/TipsDialog';
import { Icon } from '@/components/Common/Iconify/icons';
import { DialogStandaloneStore } from '@/store/module/DialogStandalone';
import i18n from '@/lib/i18n';

const toInput = (d: Date | string | null | undefined, allDay: boolean) =>
  d ? dayjs(d).format(allDay ? 'YYYY-MM-DD' : 'YYYY-MM-DDTHH:mm') : '';

const fromInput = (v: string, allDay: boolean): Date | null => {
  if (!v) return null;
  const d = dayjs(v);
  if (!d.isValid()) return null;
  return (allDay ? d.hour(12).startOf('hour') : d).toDate();
};

export const PrioritySelect = ({ value, onChange }: { value: number; onChange: (v: number) => void }) => {
  const { t } = useTranslation();
  return (
    <Select
      label={t('priority')}
      size="sm"
      selectedKeys={[String(value)]}
      onSelectionChange={(keys) => onChange(Number(Array.from(keys)[0] ?? 0))}
    >
      {[3, 2, 1, 0].map((p) => (
        <SelectItem key={String(p)} startContent={<Icon icon={PRIORITY_META[p]!.icon} className={PRIORITY_META[p]!.color} width={16} />}>
          {t(PRIORITY_META[p]!.key)}
        </SelectItem>
      ))}
    </Select>
  );
};

const TaskEditorForm = observer(({ item, preset }: { item?: TodoItem; preset?: Partial<TodoDraft> }) => {
  const { t } = useTranslation();
  const store = RootStore.Get(TodoStore);
  const notebooks = RootStore.Get(NotebookStore);
  const [allDay, setAllDay] = useState(item?.allDay ?? preset?.allDay ?? true);
  const [form, setForm] = useState({
    title: item?.title ?? preset?.title ?? '',
    description: item?.description ?? '',
    status: (item?.status ?? preset?.status ?? 'todo') as TodoStatus,
    priority: item?.priority ?? preset?.priority ?? 0,
    startAt: toInput(item?.startAt, allDay),
    dueAt: toInput(item?.dueAt ?? preset?.dueAt, allDay),
    notebookId: item?.notebookId ?? preset?.notebookId ?? null,
  });
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const switchAllDay = (v: boolean) => {
    const conv = (s: string) => toInput(fromInput(s, allDay), v);
    setForm((f) => ({ ...f, startAt: conv(f.startAt), dueAt: conv(f.dueAt) }));
    setAllDay(v);
  };

  const save = async () => {
    if (!form.title.trim()) return;
    setSaving(true);
    const draft: TodoDraft = {
      title: form.title,
      description: form.description,
      status: form.status,
      priority: form.priority,
      startAt: fromInput(form.startAt, allDay),
      dueAt: fromInput(form.dueAt, allDay),
      allDay,
      notebookId: form.notebookId,
    };
    const ok = item ? await store.update(item.id, draft) : await store.create(draft);
    setSaving(false);
    if (ok) RootStore.Get(DialogStore).close();
  };

  const remove = () =>
    showTipsDialog({
      title: t('delete-task'),
      content: t('delete-task-confirm', { title: item!.title }),
      onConfirm: async () => {
        await store.remove(item!.id);
        RootStore.Get(DialogStandaloneStore).close();
        RootStore.Get(DialogStore).close();
      },
    });

  const dateType = allDay ? 'date' : 'datetime-local';

  return (
    <div className="flex flex-col gap-3 pb-2">
      <Input
        autoFocus
        label={t('task-title')}
        value={form.title}
        onValueChange={(v) => set({ title: v })}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) save();
        }}
      />
      <div className="grid grid-cols-2 gap-2">
        <Select
          label={t('status')}
          size="sm"
          selectedKeys={[form.status]}
          onSelectionChange={(keys) => set({ status: (Array.from(keys)[0] as TodoStatus) ?? 'todo' })}
        >
          {TODO_STATUSES.map((s) => (
            <SelectItem key={s}>{t(`status-${s}`)}</SelectItem>
          ))}
        </Select>
        <PrioritySelect value={form.priority} onChange={(v) => set({ priority: v })} />
      </div>
      <div className="flex items-center justify-between">
        <span className="text-sm text-desc">{t('all-day')}</span>
        <Switch size="sm" isSelected={allDay} onValueChange={switchAllDay} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Input size="sm" type={dateType} label={t('start-date')} placeholder=" " value={form.startAt} onValueChange={(v) => set({ startAt: v })} />
        <Input size="sm" type={dateType} label={t('due-date')} placeholder=" " value={form.dueAt} onValueChange={(v) => set({ dueAt: v })} />
      </div>
      <Select
        label={t('notebooks')}
        size="sm"
        selectedKeys={[form.notebookId == null ? 'none' : String(form.notebookId)]}
        onSelectionChange={(keys) => {
          const k = Array.from(keys)[0];
          set({ notebookId: !k || k === 'none' ? null : Number(k) });
        }}
        items={[{ value: 'none', label: t('no-notebook') }, ...notebooks.options.map((o) => ({ value: String(o.id), label: o.label }))]}
      >
        {(o) => <SelectItem key={o.value}>{o.label}</SelectItem>}
      </Select>
      <Textarea label={t('task-description')} minRows={3} value={form.description} onValueChange={(v) => set({ description: v })} />
      <div className="flex justify-between gap-2">
        {item ? (
          <Button color="danger" variant="light" startContent={<Icon icon="hugeicons:delete-02" width={16} />} onPress={remove}>
            {t('delete')}
          </Button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button variant="flat" onPress={() => RootStore.Get(DialogStore).close()}>
            {t('cancel')}
          </Button>
          <Button color="primary" isLoading={saving} isDisabled={!form.title.trim()} onPress={save}>
            {t('save')}
          </Button>
        </div>
      </div>
    </div>
  );
});

export function showTaskEditor(item?: TodoItem, preset?: Partial<TodoDraft>) {
  RootStore.Get(DialogStore).setData({
    isOpen: true,
    size: 'lg',
    title: item ? i18n.t('edit-task') : i18n.t('new-task'),
    content: <TaskEditorForm item={item} preset={preset} />,
  });
}
