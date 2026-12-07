import Sortable from '/vendor/sortable/sortable.esm.js';
import {h, promptBox, toast, YAML} from './lib.js';
import {loadFile, reviewAndSave, store, updateDirty} from './store.js';

const settingsName = 'settings.yaml';
const serviceSources = [['services.yaml', 'Services'], ['bookmarks.yaml', 'Bookmarks']];

export async function renderLayout(root) {
  const [file, ...sources] = await Promise.all([
    loadFile(settingsName, !store.files[settingsName]?.dirty),
    ...serviceSources.map(([name]) => loadFile(name)),
  ]);
  if (file.dirty && file.draft == null) {
    root.replaceChildren(h('p', {class: 'banner'}, 'Save or discard your pending Appearance changes before editing the layout.'));
    return;
  }

  let doc;
  let groups;
  try {
    doc = YAML.parseDocument(file.draft ?? file.text);
    if (doc.errors.length) throw doc.errors[0];
    groups = findGroups(doc, sources.map((source, index) => [serviceSources[index][1], source.errors?.length ? null : source.model]));
  } catch (error) {
    root.replaceChildren(h('p', {class: 'banner'}, 'Open YAML & docs to edit this layout. ', error.message));
    return;
  }

  const tabSelects = new Map();
  let tabs = [];
  const list = h('div', {class: 'list layout-groups'});
  const save = h('button', {type: 'button', onclick: async () => {
    if (await reviewAndSave(settingsName)) renderLayout(root);
  }}, 'Review & Save');
  const reset = h('button', {type: 'button', class: 'ghost', onclick: () => {
    file.draft = file.text;
    file.dirty = false;
    updateDirty();
    renderLayout(root);
  }}, 'Discard changes');
  const updateToolbar = () => {
    save.disabled = !file.dirty;
    reset.hidden = !file.dirty;
    updateDirty();
  };
  const updateTabOptions = () => {
    const assignments = new Map(layoutEntries(getLayout(doc)).map(({name, pair}) => [
      name, YAML.isMap(pair.value) ? pair.value.get('tab') : undefined,
    ]));
    tabs = [...new Set([...assignments.values()].filter(value => typeof value === 'string' && value))];
    for (const [name, select] of tabSelects) {
      select.replaceChildren(h('option', {}, 'All tabs'),
        ...tabs.map(value => h('option', {}, value)),
        h('option', {}, 'Add new…'));
      select.selectedIndex = tabs.indexOf(assignments.get(name)) + 1;
    }
  };
  const commit = transform => {
    try {
      const next = doc.clone();
      transform(next);
      const text = next.toString({lineWidth: 0});
      doc = next;
      file.draft = text;
      file.dirty = text !== file.text;
      updateToolbar();
      return true;
    } catch (error) {
      toast(error.message, true);
      return false;
    }
  };

  const updateMoveButtons = () => {
    [...list.children].forEach((row, index) => {
      row.querySelector('[data-move="up"]').disabled = index === 0;
      row.querySelector('[data-move="down"]').disabled = index === list.children.length - 1;
    });
  };
  const reorder = (from, to) => {
    if (from === to || !Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= groups.length || to >= groups.length) return false;
    const moved = [...groups];
    moved.splice(to, 0, moved.splice(from, 1)[0]);
    if (!commit(next => setGroupOrder(next, moved.map(group => group.name)))) return false;
    groups = moved;
    return true;
  };

  const existing = new Map(layoutEntries(getLayout(doc)).map(({name, pair}) => [name, pair.value]));
  for (const group of groups) {
    const options = existing.get(group.name);
    const readOption = option => YAML.isMap(options) ? options.get(option) : undefined;
    const setOption = (option, value) => commit(next => setGroupOption(next, groups, group.name, option, value));
    const tab = h('select', {
      onchange: async event => {
        const select = event.currentTarget;
        const index = select.selectedIndex;
        if (index === tabs.length + 1) {
          updateTabOptions();
          const name = await promptBox('Add tab', 'Tab name');
          if (!name) return;
          setOption('tab', name);
          select.focus();
        } else {
          setOption('tab', tabs[index - 1]);
        }
        updateTabOptions();
      },
    });
    if (isEditableGroup(options)) tabSelects.set(group.name, tab);
    const columns = h('input', {
      type: 'number', min: 1, step: 1, placeholder: 'Default', value: readOption('columns') ?? '',
      oninput: event => {
        const input = event.target;
        if (!input.validity.valid) return;
        setOption('columns', input.value === '' ? undefined : input.valueAsNumber);
      },
    });
    const settings = isEditableGroup(options) ? h('div', {class: 'layout-fields'},
      field('Tab', tab),
      field('Style', selectOption(readOption('style'), [['row', 'Row'], ['column', 'Column']], value => setOption('style', value))),
      field('Columns', columns),
      field('Heading', selectOption(readOption('header'), [[true, 'Show'], [false, 'Hide']], value => setOption('header', value))),
      group.sources.includes('Bookmarks') && field('Bookmark labels',
        selectOption(readOption('iconsOnly'), [[true, 'Icons only'], [false, 'Icons and labels']], value => setOption('iconsOnly', value))))
      : h('p', {class: 'hint'}, 'Edit this group’s custom layout in YAML & docs.');
    const move = (row, delta) => {
      const from = [...list.children].indexOf(row);
      const to = from + delta;
      const target = list.children[to];
      if (!target || !reorder(from, to)) return;
      target[delta < 0 ? 'before' : 'after'](row);
      updateMoveButtons();
      const direction = delta < 0 ? 'up' : 'down';
      const button = row.querySelector('[data-move="' + direction + '"]');
      (button.disabled ? row.querySelector('[data-move]:not(:disabled)') : button)?.focus();
    };
    const row = h('div', {class: 'group layout-group'},
      h('div', {class: 'group-head layout-group-head'},
        h('span', {class: 'drag', 'aria-hidden': 'true'}, '⠿'),
        h('strong', {}, group.name),
        h('span', {class: 'muted'}, group.sources.join(' · ') || 'Layout only'),
        h('button', {type: 'button', class: 'ghost small', 'data-move': 'up', 'aria-label': 'Move ' + group.name + ' up', onclick: () => move(row, -1)}, '↑'),
        h('button', {type: 'button', class: 'ghost small', 'data-move': 'down', 'aria-label': 'Move ' + group.name + ' down', onclick: () => move(row, 1)}, '↓')),
      settings);
    list.append(row);
  }

  root.replaceChildren(
    h('div', {class: 'toolbar'}, h('h2', {}, 'Dashboard layout'), h('span', {class: 'spacer'}), reset, save),
    h('p', {class: 'muted'}, 'Drag groups to set their order. Choose All tabs to show a group on every tab.'),
    ...sources.flatMap((source, index) => source.errors?.length
      ? [h('p', {class: 'banner'}, serviceSources[index][0] + ' has YAML errors. Groups from that file could not be read.')]
      : []),
    groups.length ? list : h('p', {class: 'muted'}, 'Add a group in Services or Bookmarks to arrange it here.'));
  updateToolbar();
  updateTabOptions();
  updateMoveButtons();

  if (groups.length > 1) {
    Sortable.create(list, {handle: '.drag', animation: 150, onEnd: event => {
      if (event.oldIndex === event.newIndex) return;
      if (!reorder(event.oldIndex, event.newIndex)) {
        const remaining = [...list.children].filter(row => row !== event.item);
        list.insertBefore(event.item, remaining[event.oldIndex] ?? null);
      }
      updateMoveButtons();
    }});
  }
}

function field(label, control) {
  return h('label', {}, label, control);
}

function selectOption(current, choices, onChange) {
  const valueIndex = choices.findIndex(([value]) => value === current);
  const select = h('select', {onchange: event => {
    const value = event.target.value;
    if (value !== 'original') onChange(value === '' ? undefined : choices[Number(value)][0]);
  }}, h('option', {value: ''}, 'Default'),
  choices.map(([, label], index) => h('option', {value: String(index)}, label)),
  current != null && valueIndex < 0 && h('option', {value: 'original'}, 'Custom'));
  select.value = valueIndex < 0 ? (current == null ? '' : 'original') : String(valueIndex);
  return select;
}

function isEditableGroup(value) {
  return YAML.isMap(value) || value == null || (YAML.isScalar(value) && value.value == null);
}

function getLayout(doc, create = false) {
  if (YAML.isScalar(doc.contents) && doc.contents.value == null) {
    if (!create) return;
    const map = doc.createNode({});
    copyNodeNotes(doc.contents, map);
    doc.contents = map;
  }
  if (doc.contents != null && !YAML.isMap(doc.contents)) throw new Error('Settings must be a mapping.');
  let layout = doc.get('layout', true);
  if (layout == null || (YAML.isScalar(layout) && layout.value == null)) {
    if (!create) return;
    const map = doc.createNode({});
    if (layout) copyNodeNotes(layout, map);
    doc.set('layout', map);
    layout = map;
  }
  if (!YAML.isMap(layout) && !YAML.isSeq(layout)) throw new Error('The layout must be a mapping or a list of group mappings.');
  return layout;
}

function layoutEntries(layout) {
  if (!layout) return [];
  const used = new Set();
  return layout.items.map(item => {
    const pair = YAML.isMap(layout) ? item : YAML.isMap(item) && item.items.length === 1 ? item.items[0] : undefined;
    const name = pair?.key?.value;
    if (typeof name !== 'string' || used.has(name)) throw new Error('Cannot edit layout entries without unique group names.');
    used.add(name);
    return {name, pair, item};
  });
}

function findGroups(doc, sources) {
  const groups = new Map(layoutEntries(getLayout(doc)).map(({name}) => [name, {name, sources: []}]));
  for (const [source, model] of sources) {
    if (!Array.isArray(model)) continue;
    for (const group of model) {
      if (!group || typeof group !== 'object' || Array.isArray(group)) continue;
      for (const name of Object.keys(group)) {
        if (!groups.has(name)) groups.set(name, {name, sources: []});
        const labels = groups.get(name).sources;
        if (!labels.includes(source)) labels.push(source);
      }
    }
  }
  return [...groups.values()];
}

function createGroup(doc, layout, name) {
  const pair = doc.createPair(name, {});
  if (YAML.isMap(layout)) layout.items.push(pair);
  else {
    const map = doc.createNode({});
    map.items.push(pair);
    layout.items.push(map);
  }
  return pair;
}

function setGroupOrder(doc, names) {
  const layout = getLayout(doc, true);
  const existing = new Map(layoutEntries(layout).map(({name, item}) => [name, item]));
  for (const name of names) {
    if (!existing.has(name)) {
      createGroup(doc, layout, name);
      existing.set(name, layout.items.at(-1));
    }
  }
  layout.items = names.map(name => existing.get(name));
}

function setGroupOption(doc, groups, name, option, value) {
  let entries = layoutEntries(getLayout(doc));
  let pair = entries.find(entry => entry.name === name)?.pair;
  if (!pair) {
    if (value === undefined) return;
    // Homepage places configured groups before groups without a layout entry.
    // Add preceding groups as well so assigning an option doesn't move this group.
    const through = groups.findIndex(group => group.name === name) + 1;
    setGroupOrder(doc, groups.slice(0, through).map(group => group.name));
    entries = layoutEntries(getLayout(doc));
    pair = entries.find(entry => entry.name === name).pair;
  }
  if (!isEditableGroup(pair.value)) throw new Error('Edit this group’s custom layout in YAML & docs.');
  if (value === undefined) {
    if (YAML.isMap(pair.value)) pair.value.delete(option);
    return;
  }
  if (!YAML.isMap(pair.value)) {
    const map = doc.createNode({});
    if (pair.value) copyNodeNotes(pair.value, map);
    pair.value = map;
  }
  pair.value.set(option, value);
}

function copyNodeNotes(from, to) {
  to.comment = from.comment;
  to.commentBefore = from.commentBefore;
  to.spaceBefore = from.spaceBefore;
  to.anchor = from.anchor;
}
