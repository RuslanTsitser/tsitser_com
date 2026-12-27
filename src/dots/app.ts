import { drag } from 'd3-drag';
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  type SimulationNodeDatum,
} from 'd3-force';
import { select } from 'd3-selection';
import 'd3-transition';
import { zoom, zoomIdentity, zoomTransform } from 'd3-zoom';
import { t, translatePage } from './i18n';
import { store } from './store';
import type { Dot } from './types';

type Node = Dot & SimulationNodeDatum & { x: number; y: number };
type Link = { source: Node; target: Node };

const byId = <T extends Element>(id: string) => document.getElementById(id) as unknown as T;
const svgEl = byId<SVGSVGElement>('field');
const card = byId<HTMLElement>('card');
const form = byId<HTMLFormElement>('form');
const textField = byId<HTMLTextAreaElement>('text');
const nameField = byId<HTMLInputElement>('name');
const listView = byId<HTMLElement>('list');
const listBtn = byId<HTMLButtonElement>('list-btn');
const sendBtn = byId<HTMLButtonElement>('send');
const statusEl = byId<HTMLElement>('status');
const errorEl = byId<HTMLElement>('error');

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const duration = () => (calm.matches ? 0 : 500);

let nodes: Node[] = [];
let links: Link[] = [];
let selected: Node | null = null;
const OPENED_KEY = 'opened';
/** The hint is for the first visit only: later the tree is shown at once. */
let opened = localStorage.getItem(OPENED_KEY) !== null;

const svg = select(svgEl);
const world = svg.append('g');
const linkLayer = world.append('g').attr('class', 'links');
const nodeLayer = world.append('g');

function showCta() {
  // The dot itself is announced to screen readers, so the hint is only visual.
  const cta = world.append('g').attr('class', 'cta').attr('aria-hidden', 'true');
  cta.append('text').attr('y', -112).text(t.cta);
  cta.append('path').attr('d', 'M 6 -96 C 34 -78, 30 -50, 7 -28 M 9 -43 L 6 -27 L 22 -31');
  cta.on('click', () => open(nodes[0]));
}

const linkForce = forceLink<Node, Link>([]).distance(125).strength(0.7);
const simulation = forceSimulation<Node>([])
  .force('link', linkForce)
  .force('charge', forceManyBody().strength(-420).distanceMax(600))
  .force('collide', forceCollide(52))
  .on('tick', draw);

const zoomer = zoom<SVGSVGElement, unknown>()
  .scaleExtent([0.25, 2.5])
  .on('zoom', (event) => {
    world.attr('transform', event.transform);
    svgEl.classList.toggle('far', event.transform.k < 0.6);
    placeCard();
  });
svg.call(zoomer).on('dblclick.zoom', null);

const dragger = drag<SVGGElement, Node>()
  .clickDistance(6)
  .on('start', (event) => {
    if (!event.active) simulation.alphaTarget(0.2).restart();
  })
  .on('drag', (event, node) => {
    node.fx = event.x;
    node.fy = event.y;
  })
  .on('end', (event, node) => {
    if (!event.active) simulation.alphaTarget(0);
    if (node !== selected && node.id !== 'root') release(node);
  });

function release(node: Node) {
  node.fx = null;
  node.fy = null;
}

function snippet(text: string) {
  if (text.length <= 26) return text;
  const cut = text.slice(0, 26);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 12)).replace(/[\s,.:;]+$/, '')}…`;
}

function childCount(id: string) {
  return nodes.filter((node) => node.parentId === id).length;
}

function pathToRoot(node: Node | null) {
  const ids = new Set<string>();
  for (let at = node; at; at = nodes.find((n) => n.id === at!.parentId) ?? null) ids.add(at.id);
  return ids;
}

function render() {
  const visible = opened ? nodes : nodes.filter((node) => node.id === 'root');
  const visibleLinks = opened ? links : [];
  const path = pathToRoot(selected);

  linkLayer
    .selectAll<SVGLineElement, Link>('line')
    .data(visibleLinks, (link) => link.target.id)
    .join('line')
    .classed('on-path', (link) => path.has(link.target.id));

  nodeLayer
    .selectAll<SVGGElement, Node>('g.dot')
    .data(visible, (node) => node.id)
    .join((enter) => {
      const g = enter
        .append('g')
        .attr('class', 'dot')
        .attr('tabindex', 0)
        .attr('role', 'button')
        .on('click', (_, node) => open(node))
        .on('keydown', (event: KeyboardEvent, node) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          open(node);
        })
        .call(dragger);
      g.append('circle').attr('class', 'hit').attr('r', 24);
      g.append('circle').attr('class', 'mark');
      g.append('text');
      return g;
    })
    .classed('owner', (node) => Boolean(node.owner))
    .classed('pending', (node) => Boolean(node.pending))
    .classed('selected', (node) => node === selected)
    .classed('waiting', () => !opened)
    .attr('aria-label', (node) => `${node.author}: ${node.text}`)
    .each(function (node) {
      const r = node.id === 'root' ? 13 : 6 + Math.min(childCount(node.id), 6) * 0.8;
      const g = select(this);
      g.select('.mark').attr('r', r);
      g.select('text').attr('y', r + 17).text(!opened ? '' : node.id === 'root' ? node.author : snippet(node.text));
    });

  simulation.nodes(visible);
  linkForce.links(visibleLinks);
  draw();
}

function draw() {
  linkLayer
    .selectAll<SVGLineElement, Link>('line')
    .attr('x1', (link) => link.source.x)
    .attr('y1', (link) => link.source.y)
    .attr('x2', (link) => link.target.x)
    .attr('y2', (link) => link.target.y);
  nodeLayer
    .selectAll<SVGGElement, Node>('g.dot')
    .attr('transform', (node) => `translate(${node.x},${node.y})`);
  placeCard();
}

function settle(alpha: number) {
  if (calm.matches) {
    simulation.alpha(alpha).stop().tick(300);
    draw();
  } else {
    simulation.alpha(alpha).restart();
  }
}

function placeCard() {
  if (!selected) return;
  const [x, y] = zoomTransform(svgEl).apply([selected.x, selected.y]);
  const half = card.offsetWidth / 2;
  const left = Math.min(Math.max(x, half + 12), innerWidth - half - 12);
  card.style.transform = `translate(${left - half}px, ${y + 30}px)`;
}

/** Moves the camera so that the node sits at the given share of the screen height. */
function lookAt(node: Node, heightShare: number) {
  const k = Math.max(zoomTransform(svgEl).k, 0.9);
  const target = zoomIdentity
    .translate(innerWidth / 2 - node.x * k, innerHeight * heightShare - node.y * k)
    .scale(k);
  svg.transition().duration(duration()).call(zoomer.transform, target);
}

function open(node: Node) {
  if (selected && selected !== node && selected.id !== 'root') release(selected);
  if (selected !== node) {
    textField.value = '';
    errorEl.textContent = '';
  }
  selected = node;
  // The card hangs under this dot, so the dot must not drift while it is open.
  node.fx = node.x;
  node.fy = node.y;

  const firstOpen = !opened;
  opened = true;
  localStorage.setItem(OPENED_KEY, '1');
  world.select('.cta').remove();

  byId<HTMLElement>('card-author').textContent = node.author;
  const date = byId<HTMLElement>('card-date');
  date.textContent = node.createdAt ? new Date(node.createdAt).toLocaleDateString(document.documentElement.lang) : '';
  byId<HTMLElement>('card-text').textContent = node.text;
  const link = byId<HTMLAnchorElement>('card-link');
  link.hidden = !node.link;
  if (node.link) {
    link.href = node.link.href;
    link.textContent = node.link.label;
  }

  form.hidden = Boolean(node.pending);
  byId<HTMLElement>('pending').hidden = !node.pending;

  card.hidden = false;
  render();
  if (firstOpen) settle(1);
  lookAt(node, 0.24);
  // On touch screens focusing would throw the keyboard over the text before it is read.
  if (matchMedia('(pointer: fine)').matches && !node.pending) textField.focus({ preventScroll: true });
}

function close({ refocus = true } = {}) {
  if (!selected) return;
  const node = selected;
  selected = null;
  if (node.id !== 'root') release(node);
  card.hidden = true;
  render();
  if (refocus) focusDot(node);
}

function focusDot(node: Node) {
  nodeLayer
    .selectAll<SVGGElement, Node>('g.dot')
    .filter((other) => other === node)
    .node()
    ?.focus({ preventScroll: true });
}

function addNode(dot: Dot) {
  const parent = nodes.find((node) => node.id === dot.parentId);
  const siblings = childCount(dot.parentId ?? '');
  // Children start on the far side of their parent, otherwise branches cross each other.
  const angle =
    parent && parent.parentId
      ? Math.atan2(parent.y, parent.x) + Math.ceil(siblings / 2) * (siblings % 2 ? 0.9 : -0.9)
      : siblings * 2.4 - 2.6;
  const node: Node = {
    ...dot,
    x: (parent?.x ?? 0) + (parent ? Math.cos(angle) * 40 : 0),
    y: (parent?.y ?? 0) + (parent ? Math.sin(angle) * 40 : 0),
  };
  nodes.push(node);
  if (parent) links.push({ source: parent, target: node });
  return node;
}

function renderList() {
  const branch = (parentId: string | null): HTMLUListElement | null => {
    const children = nodes.filter((node) => node.parentId === parentId);
    if (!children.length) return null;
    const ul = document.createElement('ul');
    for (const node of children) {
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      const author = document.createElement('b');
      author.textContent = node.author;
      button.append(author, ` ${node.text}`);
      button.addEventListener('click', () => {
        toggleList(false);
        open(node);
      });
      li.append(button);
      const nested = branch(node.id);
      if (nested) li.append(nested);
      ul.append(li);
    }
    return ul;
  };
  listView.replaceChildren(branch(null) ?? '');
}

function toggleList(show: boolean) {
  if (show) {
    close({ refocus: false });
    renderList();
  }
  listView.hidden = !show;
  listBtn.textContent = show ? t.asDots : t.asList;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const parent = selected;
  const text = textField.value.trim();
  if (!parent) return;
  if (!text) {
    errorEl.textContent = t.empty;
    textField.focus();
    return;
  }
  errorEl.textContent = '';
  statusEl.textContent = '';
  sendBtn.disabled = true;
  try {
    const dot = await store.add({ parentId: parent.id, text, author: nameField.value.trim() || t.guest });
    const node = addNode(dot);
    statusEl.textContent = dot.pending ? t.sentForReview : t.published;
    // The visitor may have opened another dot while this one was being checked.
    if (selected !== parent) {
      render();
      settle(0.3);
      return;
    }
    textField.value = '';
    close({ refocus: false });
    settle(0.6);
    lookAt(parent, 0.45);
    focusDot(node);
  } catch (error) {
    console.error('Could not save the comment', error);
    if (selected === parent) errorEl.textContent = (error as Error).message;
  } finally {
    sendBtn.disabled = false;
  }
});

textField.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) form.requestSubmit();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') close();
});
svg.on('click', (event: MouseEvent) => {
  if (event.target === svgEl) close({ refocus: false });
});
byId<HTMLButtonElement>('close').addEventListener('click', () => close());
listBtn.addEventListener('click', () => toggleList(listView.hidden));
addEventListener('resize', placeCard);

async function refresh() {
  const known = new Map(nodes.map((node) => [node.id, node]));
  const loaded = await store.load();
  const ids = new Set(loaded.map((dot) => dot.id));
  let changed = false;

  for (const dot of loaded) {
    const node = known.get(dot.id);
    if (!node) {
      addNode(dot);
      changed = true;
    } else if (node.pending && !dot.pending) {
      node.pending = false;
      changed = true;
    }
  }
  if (nodes.some((node) => !ids.has(node.id))) {
    if (selected && !ids.has(selected.id)) close({ refocus: false });
    nodes = nodes.filter((node) => ids.has(node.id));
    links = links.filter((link) => ids.has(link.target.id));
    changed = true;
  }
  return changed;
}

/** Lays the tree out before it is shown and fits it on the screen while the labels stay readable. */
function showTree() {
  simulation.alpha(1).tick(300);
  draw();
  const xs = nodes.map((node) => node.x);
  const ys = nodes.map((node) => node.y);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const k = Math.max(0.6, Math.min(1, innerWidth / (right - left + 180), innerHeight / (bottom - top + 160)));
  svg.call(
    zoomer.transform,
    zoomIdentity
      .translate(innerWidth / 2 - ((left + right) / 2) * k, innerHeight / 2 - ((top + bottom) / 2) * k)
      .scale(k),
  );
}

async function start() {
  try {
    await refresh();
  } catch (error) {
    console.error('Could not load comments', error);
    statusEl.textContent = t.loadFailed;
    statusEl.classList.add('visible');
    return;
  }
  nodes[0].fx = 0;
  nodes[0].fy = 0;
  simulation.stop();
  svg.call(zoomer.transform, zoomIdentity.translate(innerWidth / 2, innerHeight / 2));
  render();
  if (opened) showTree();
  else showCta();

  setInterval(async () => {
    if (document.hidden || sendBtn.disabled) return;
    try {
      if (!(await refresh()) || !opened) return;
      render();
      settle(0.3);
    } catch (error) {
      console.error('Could not refresh comments', error);
    }
  }, 20_000);
}

translatePage();
start();
