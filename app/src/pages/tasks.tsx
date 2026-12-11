import { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import { Button, Input, Tab, Tabs } from '@heroui/react';
import { RootStore } from '@/store';
import { TodoStore, TodoView } from '@/store/todoStore';
import { NotebookStore } from '@/store/notebookStore';
import { ScrollArea } from '@/components/Common/ScrollArea';
import { Icon } from '@/components/Common/Iconify/icons';
import { showTaskEditor } from '@/components/Todo/TaskEditor';
import { TaskBoardView, TaskCalendarView, TaskListView } from '@/components/Todo/TaskViews';

/** Quick-add: "写周报 明天" / "交方案 12-20" style suffixes set the due date. */
function parseQuickAdd(text: string): { title: string; dueAt?: Date } {
  const m = text.match(/\s+(今天|明天|后天|today|tomorrow|(\d{4}-)?\d{1,2}-\d{1,2})$/i);
  if (!m) return { title: text };
  const token = m[1]!.toLowerCase();
  const today = dayjs().startOf('day').hour(12);
  let due: dayjs.Dayjs | undefined;
  if (token === '今天' || token === 'today') due = today;
  else if (token === '明天' || token === 'tomorrow') due = today.add(1, 'day');
  else if (token === '后天') due = today.add(2, 'day');
  else {
    const parsed = dayjs(token.length <= 5 ? `${today.year()}-${token}` : token);
    if (parsed.isValid()) due = parsed.hour(12);
  }
  return due ? { title: text.slice(0, m.index).trim(), dueAt: due.toDate() } : { title: text };
}

const Page = observer(() => {
  const { t } = useTranslation();
  const store = RootStore.Get(TodoStore);
  const notebooks = RootStore.Get(NotebookStore);
  const [quick, setQuick] = useState('');
  const view = (store.view.value ?? 'list') as TodoView;

  useEffect(() => {
    store.load();
    notebooks.refresh();
  }, []);

  const submitQuick = async () => {
    const { title, dueAt } = parseQuickAdd(quick.trim());
    if (!title) return;
    setQuick('');
    await store.create({ title, dueAt: dueAt ?? null, allDay: true });
  };

  return (
    <ScrollArea className="h-full px-4 md:px-6 pb-8">
      <div className="flex flex-wrap items-center gap-2 py-3 sticky top-0 z-10 bg-background/80 backdrop-blur">
        <Tabs size="sm" selectedKey={view} onSelectionChange={(k) => store.view.setValue(k as TodoView)}>
          <Tab key="list" title={<div className="flex items-center gap-1"><Icon icon="solar:list-check-linear" width={16} />{t('view-list')}</div>} />
          <Tab key="board" title={<div className="flex items-center gap-1"><Icon icon="solar:widget-4-linear" width={16} />{t('view-board')}</div>} />
          <Tab key="calendar" title={<div className="flex items-center gap-1"><Icon icon="solar:calendar-linear" width={16} />{t('view-calendar')}</div>} />
        </Tabs>
        <Input
          size="sm"
          className="w-[180px]"
          placeholder={t('search')}
          value={store.searchText}
          onValueChange={(v) => (store.searchText = v)}
          startContent={<Icon icon="mingcute:search-line" width={14} />}
          isClearable
          onClear={() => (store.searchText = '')}
        />
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="light" onPress={() => store.importLegacy()} startContent={<Icon icon="solar:import-linear" width={16} />}>
            {t('import-legacy-todos')}
          </Button>
          <Button size="sm" color="primary" onPress={() => showTaskEditor()} startContent={<Icon icon="mingcute:add-line" width={16} />}>
            {t('new-task')}
          </Button>
        </div>
      </div>

      <Input
        className="mb-4 max-w-[860px]"
        variant="bordered"
        placeholder={t('quick-add-task-placeholder')}
        value={quick}
        onValueChange={setQuick}
        startContent={<Icon icon="mingcute:add-circle-line" width={18} className="text-desc" />}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) submitQuick();
        }}
      />

      {!store.loading && store.items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-16 text-desc">
          <Icon icon="solar:checklist-minimalistic-linear" width={48} />
          <div>{t('no-tasks')}</div>
        </div>
      ) : view === 'board' ? (
        <TaskBoardView />
      ) : view === 'calendar' ? (
        <TaskCalendarView />
      ) : (
        <TaskListView />
      )}
    </ScrollArea>
  );
});

export default Page;
