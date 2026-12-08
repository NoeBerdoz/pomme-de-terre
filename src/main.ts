import './styles/overlay.css';
import './styles/ui.css';
import { Engine } from './core/engine';
import { Director } from './core/director';
import { STEPS } from './deck';
import { Overlay } from './ui/overlay';
import { Loader } from './ui/loader';
import { bindInput } from './ui/input';
import { createDevtools } from './ui/devtools';
import { createWorlds } from './worlds';

async function main(): Promise<void> {
  const canvas = document.getElementById('stage') as HTMLCanvasElement;
  const overlayRoot = document.getElementById('overlay')!;
  const uiRoot = document.getElementById('ui')!;

  const loader = new Loader(uiRoot);
  const engine = new Engine(canvas);
  await engine.init((label, p) => loader.set(label, p * 0.5));

  const director = new Director(STEPS, engine);
  const byWorld = director.beatsByWorld();

  const worlds = createWorlds();
  let i = 0;
  for (const w of worlds) {
    loader.set('Scènes', 0.5 + (0.2 * i++) / worlds.length);
    await engine.addWorld(w, byWorld.get(w.id) ?? []);
  }
  await engine.warmUp(byWorld, (p) => loader.set('Préparation des images', 0.7 + 0.3 * p));

  const overlay = new Overlay(overlayRoot, STEPS.length);
  director.listen(overlay);
  const hooks = createDevtools(uiRoot, director, engine);
  engine.start();
  loader.ready();

  // ?step=12 or ?step=12.2 (step 12, its 2nd beat; the R tag shows it) or ?beat=20 (global index)
  // jumps straight there, for rehearsals, reviews and screenshots. The URL follows the show.
  const params = new URLSearchParams(location.search);
  const [stepPart, inStepPart] = (params.get('step') ?? '').split('.');
  const startStep = Number(stepPart);
  const inStep = Math.max(1, Number(inStepPart) || 1);
  const stepBeat = director.beats.find((b) => b.step.n === startStep && b.inStep === inStep - 1)
    ?? director.beats.find((b) => b.step.n === startStep);
  const startBeat = params.get('beat') ?? (stepBeat ? String(stepBeat.index) : null);
  let started = false;
  const begin = () => {
    if (started) return;
    started = true;
    loader.hide();
  };
  if (startStep || startBeat) {
    begin();
    engine.fade = 1;
    if (startBeat) director.jumpToBeat(Number(startBeat));
    else director.jumpToStep(startStep);
  }
  director.listen({ onBeat: () => begin() });
  bindInput(director, hooks);

  // Debug handle for the console and automated screenshots.
  (window as unknown as { show: unknown }).show = { engine, director };
}

main().catch((e) => {
  console.error(e);
  document.body.insertAdjacentHTML(
    'beforeend',
    `<pre style="position:fixed;inset:0;color:#f88;padding:2em;white-space:pre-wrap;font:14px monospace">${String(e?.stack ?? e)}</pre>`,
  );
});
