import { observer } from 'mobx-react-lite';
import { useState } from 'react';
import { Button, Input, Select, SelectItem } from '@heroui/react';
import EmojiPicker, { EmojiStyle, Theme } from 'emoji-picker-react';
import i18n from '@/lib/i18n';
import { RootStore } from '@/store';
import { DialogStore } from '@/store/module/Dialog';
import { NotebookStore } from '@/store/notebookStore';
import { BlinkoStore } from '@/store/blinkoStore';

const NameForm = ({ defaultValue, onSave }: { defaultValue: string; onSave: (name: string) => Promise<unknown> }) => {
  const [name, setName] = useState(defaultValue);
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      await onSave(trimmed);
      RootStore.Get(DialogStore).close();
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="flex items-center gap-2 pb-4">
      <Input
        autoFocus
        aria-label={i18n.t('notebook-name')}
        placeholder={i18n.t('notebook-name')}
        value={name}
        maxLength={255}
        onValueChange={setName}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) submit();
        }}
      />
      <Button color="primary" isDisabled={!name.trim()} isLoading={saving} onPress={submit}>
        {i18n.t('save')}
      </Button>
    </div>
  );
};

/** Prompt for a notebook name, used for both create and rename. */
export const showNotebookNameDialog = (opts: { title: string; defaultValue?: string; onSave: (name: string) => Promise<unknown> }) => {
  RootStore.Get(DialogStore).setData({
    isOpen: true,
    title: opts.title,
    content: <NameForm defaultValue={opts.defaultValue ?? ''} onSave={opts.onSave} />,
  });
};

export const showNotebookIconDialog = (notebookId: number, theme?: string) => {
  RootStore.Get(DialogStore).setData({
    isOpen: true,
    title: i18n.t('change-icon'),
    content: (
      <div className="w-full">
        <EmojiPicker
          width="100%"
          className="border-none"
          emojiStyle={EmojiStyle.NATIVE}
          theme={theme == 'dark' ? Theme.DARK : Theme.LIGHT}
          onEmojiClick={async (e) => {
            await RootStore.Get(NotebookStore).update({ id: notebookId, icon: e.emoji });
            RootStore.Get(DialogStore).close();
          }}
        />
      </div>
    ),
  });
};

const NO_NOTEBOOK = 'none';

const MoveForm = observer(({ noteIds, currentId, onDone }: { noteIds: number[]; currentId: number | null; onDone?: () => void }) => {
  const notebooks = RootStore.Get(NotebookStore);
  const [selected, setSelected] = useState<string>(currentId == null ? NO_NOTEBOOK : String(currentId));
  const [saving, setSaving] = useState(false);
  const items = [{ key: NO_NOTEBOOK, label: i18n.t('no-notebook') }, ...notebooks.options.map((o) => ({ key: String(o.id), label: o.label }))];
  return (
    <div className="flex items-center gap-2 pb-4">
      <Select
        aria-label={i18n.t('move-to-notebook')}
        selectedKeys={[selected]}
        onSelectionChange={(keys) => {
          const key = Array.from(keys)[0];
          if (key != null) setSelected(String(key));
        }}
        items={items}
      >
        {(item) => <SelectItem key={item.key}>{item.label}</SelectItem>}
      </Select>
      <Button
        color="primary"
        isLoading={saving}
        onPress={async () => {
          setSaving(true);
          try {
            await notebooks.moveNotes(noteIds, selected === NO_NOTEBOOK ? null : Number(selected));
            RootStore.Get(DialogStore).close();
            onDone?.();
          } finally {
            setSaving(false);
          }
        }}
      >
        {i18n.t('save')}
      </Button>
    </div>
  );
});

export const showMoveToNotebookDialog = (noteIds: number[], currentId: number | null = null, onDone?: () => void) => {
  if (noteIds.length === 0) return;
  const notebooks = RootStore.Get(NotebookStore);
  if (!notebooks.notebookList.value) notebooks.refresh();
  RootStore.Get(DialogStore).setData({
    isOpen: true,
    title: i18n.t('move-to-notebook'),
    content: <MoveForm noteIds={noteIds} currentId={currentId} onDone={onDone} />,
  });
};

/** Move from the note context menu: uses the note under the cursor. */
export const handleMoveSelectedNoteToNotebook = () => {
  const note = RootStore.Get(BlinkoStore).curSelectedNote;
  if (!note?.id) return;
  showMoveToNotebookDialog([note.id], (note as any).notebookId ?? null);
};
