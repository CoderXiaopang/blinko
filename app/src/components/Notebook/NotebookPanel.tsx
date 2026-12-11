import { useEffect } from 'react';
import { observer } from 'mobx-react-lite';
import TreeView, { flattenTree } from 'react-accessible-treeview';
import { Dropdown, DropdownItem, DropdownMenu, DropdownTrigger } from '@heroui/react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useTheme } from 'next-themes';
import { useMediaQuery } from 'usehooks-ts';
import { Icon } from '@/components/Common/Iconify/icons';
import { SideBarItem } from '@/components/Layout';
import { RootStore } from '@/store';
import { BlinkoStore } from '@/store/blinkoStore';
import { BaseStore } from '@/store/baseStore';
import { NOTEBOOK_DROP_ATTR, NotebookStore, notebookIdAtPoint } from '@/store/notebookStore';
import { eventBus } from '@/lib/event';
import { showTipsDialog } from '@/components/Common/TipsDialog';
import { DialogStandaloneStore } from '@/store/module/DialogStandalone';
import { showNotebookIconDialog, showNotebookNameDialog } from './NotebookDialogs';

const NotebookIcon = ({ icon, open }: { icon?: string; open?: boolean }) =>
  icon ? (
    icon.includes(':') ? <Icon icon={icon} width="20" height="20" /> : <span className="w-5 text-center">{icon}</span>
  ) : (
    <Icon icon={open ? 'mdi:folder-open-outline' : 'mdi:folder-outline'} width="20" height="20" />
  );

type RowActions = {
  openNotebook: (id: number) => void;
  createNotebook: (parentId: number | null) => void;
  renameNotebook: (id: number, current: string) => void;
  deleteNotebook: (id: number, name: string) => void;
  closeOnMobile: () => void;
  theme?: string;
};

/** One tree row. An observer of its own so selection and drag-hover state re-render it. */
const NotebookRow = observer(
  ({ id, name, meta, isBranch, isExpanded, level, nodeProps, onToggle, actions }: {
    id: number;
    name: string;
    meta: { icon?: string; color?: string; noteCount?: number; parentId?: number | null };
    isBranch: boolean;
    isExpanded: boolean;
    level: number;
    nodeProps: any;
    onToggle: (e: any) => void;
    actions: RowActions;
  }) => {
    const { t } = useTranslation();
    const notebooks = RootStore.Get(NotebookStore);
    const blinko = RootStore.Get(BlinkoStore);
    const { openNotebook, createNotebook, renameNotebook, deleteNotebook, closeOnMobile, theme } = actions;
    const isSelected = blinko.noteListFilterConfig.notebookId === id;
    const isDropTarget = notebooks.isDraggingNote && notebooks.dragHoverId === id;
    return (
      <div {...nodeProps} style={{ paddingLeft: 16 * (level - 1) }}>
        <div
          {...{ [NOTEBOOK_DROP_ATTR]: id }}
          title={notebooks.isDraggingNote ? t('drop-to-move-to-notebook') : name}
          className={`${SideBarItem} relative group !gap-1 ${isSelected ? '!bg-primary !text-primary-foreground' : ''} ${
            isDropTarget ? 'ring-2 ring-primary bg-primary/10' : ''
          }`}
          onClick={() => {
            openNotebook(id);
            closeOnMobile();
          }}
          onDoubleClick={() => renameNotebook(id, name)}
        >
          <span
            className={`flex w-4 shrink-0 justify-center ${isBranch ? '' : 'invisible'}`}
            onClick={(e) => {
              e.stopPropagation();
              onToggle(e);
            }}
          >
            <Icon icon={isExpanded ? 'gravity-ui:caret-down' : 'gravity-ui:caret-right'} width="14" height="14" />
          </span>
          <span style={meta?.color ? { color: meta.color } : undefined}>
            <NotebookIcon icon={meta?.icon} open={isExpanded} />
          </span>
          <span className="truncate font-normal">{name}</span>
          {(meta?.noteCount ?? 0) > 0 && <span className="text-xs opacity-50 ml-1">{meta.noteCount}</span>}

          <span className="ml-auto flex items-center opacity-0 group-hover:opacity-100 !transition-all">
            <span
              role="button"
              aria-label={t('new-sub-notebook')}
              title={t('new-sub-notebook')}
              className="rounded p-0.5 hover:bg-default-200"
              onClick={(e) => {
                e.stopPropagation();
                createNotebook(id);
              }}
            >
              <Icon icon="mdi:plus" width="16" height="16" />
            </span>
            <Dropdown>
              <DropdownTrigger>
                <span role="button" aria-label="more" className="rounded p-0.5 hover:bg-default-200" onClick={(e) => e.stopPropagation()}>
                  <Icon icon="ri:more-fill" width="16" height="16" />
                </span>
              </DropdownTrigger>
              <DropdownMenu aria-label="Notebook actions">
                <DropdownItem key="sub" startContent={<Icon icon="mdi:folder-plus-outline" width="18" />} onPress={() => createNotebook(id)}>
                  {t('new-sub-notebook')}
                </DropdownItem>
                <DropdownItem key="rename" startContent={<Icon icon="ic:outline-drive-file-rename-outline" width="18" />} onPress={() => renameNotebook(id, name)}>
                  {t('rename')}
                </DropdownItem>
                <DropdownItem key="icon" startContent={<Icon icon="gg:smile" width="18" />} onPress={() => { closeOnMobile(); showNotebookIconDialog(id, theme); }}>
                  {t('change-icon')}
                </DropdownItem>
                <DropdownItem key="up" startContent={<Icon icon="icon-park-outline:up-one" width="18" />} onPress={() => notebooks.move(id, -1)}>
                  {t('move-up')}
                </DropdownItem>
                <DropdownItem key="down" startContent={<Icon icon="icon-park-outline:down-one" width="18" />} onPress={() => notebooks.move(id, 1)}>
                  {t('move-down')}
                </DropdownItem>
                {meta?.parentId != null ? (
                  <DropdownItem key="top" startContent={<Icon icon="mdi:arrow-collapse-left" width="18" />} onPress={() => notebooks.update({ id, parentId: null })}>
                    {t('move-to-top-level')}
                  </DropdownItem>
                ) : null}
                <DropdownItem key="delete" className="text-danger" color="danger" startContent={<Icon icon="mingcute:delete-2-line" width="18" />} onPress={() => deleteNotebook(id, name)}>
                  {t('delete')}
                </DropdownItem>
              </DropdownMenu>
            </Dropdown>
          </span>
        </div>
      </div>
    );
  },
);

export const NotebookPanel = observer(() => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { theme } = useTheme();
  const isPc = useMediaQuery('(min-width: 768px)');
  const notebooks = RootStore.Get(NotebookStore);
  const blinko = RootStore.Get(BlinkoStore);
  const base = RootStore.Get(BaseStore);
  const tree = notebooks.tree;

  // While a note card is dragged, track which notebook row is under the pointer.
  useEffect(() => {
    if (!notebooks.isDraggingNote) return;
    const onMove = (e: PointerEvent | TouchEvent) => {
      const p = 'touches' in e ? e.touches[0] : e;
      if (p) notebooks.dragHoverId = notebookIdAtPoint(p.clientX, p.clientY);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('touchmove', onMove);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('touchmove', onMove);
      notebooks.dragHoverId = null;
    };
  }, [notebooks.isDraggingNote]);

  const closeOnMobile = () => {
    if (!isPc) eventBus.emit('close-sidebar');
  };

  const createNotebook = (parentId: number | null) => {
    closeOnMobile();
    showNotebookNameDialog({
      title: t(parentId == null ? 'new-notebook' : 'new-sub-notebook'),
      onSave: (name) => notebooks.create(name, parentId),
    });
  };

  const renameNotebook = (id: number, current: string) => {
    closeOnMobile();
    showNotebookNameDialog({ title: t('rename'), defaultValue: current, onSave: (name) => notebooks.update({ id, name }) });
  };

  const deleteNotebook = (id: number, name: string) => {
    closeOnMobile();
    showTipsDialog({
      title: t('confirm-to-delete'),
      content: t('delete-notebook-confirm', { name }),
      onConfirm: async () => {
        await notebooks.remove(id);
        RootStore.Get(DialogStandaloneStore).close();
        if (blinko.noteListFilterConfig.notebookId === id) navigate('/?path=all', { replace: true });
      },
    });
  };

  const openNotebook = (id: number) => {
    // @ts-ignore same pattern as the tag panel
    base.currentRouter = blinko.allTagRouter;
    navigate('/?path=all&notebookId=' + id);
  };

  return (
    <>
      <div className="ml-2 mt-2 mb-1 flex items-center text-xs font-bold text-primary group/nbhead">
        <span>{t('notebooks')}</span>
        <button
          aria-label={t('new-notebook')}
          title={t('new-notebook')}
          className="ml-auto mr-1 rounded p-0.5 opacity-60 hover:opacity-100 hover:bg-default-100"
          onClick={() => createNotebook(null)}
        >
          <Icon icon="mdi:plus" width="16" height="16" />
        </button>
      </div>

      {tree.length === 0 ? (
        <button className={`${SideBarItem} text-sm opacity-60 font-normal mb-2`} onClick={() => createNotebook(null)}>
          <Icon icon="mdi:folder-plus-outline" width="20" height="20" />
          <span>{t('new-notebook')}</span>
        </button>
      ) : (
        <TreeView
          className="mb-2"
          data={flattenTree({ name: '', children: tree as any })}
          aria-label="notebook tree"
          clickAction="FOCUS"
          multiSelect={false}
          nodeRenderer={({ element, isBranch, isExpanded, getNodeProps, level, handleExpand }) => (
            <NotebookRow
              id={Number(element.id)}
              name={element.name}
              meta={element.metadata as any}
              isBranch={isBranch}
              isExpanded={isExpanded}
              level={level}
              nodeProps={getNodeProps({ onClick: () => {} })}
              onToggle={handleExpand}
              actions={{ openNotebook, createNotebook, renameNotebook, deleteNotebook, closeOnMobile, theme }}
            />
          )}
        />
      )}
    </>
  );
});
