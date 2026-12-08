import type { StepDef } from './core/types';

/**
 * The 18 steps of the show (40 beats), their beats (one Space press each) and their on-screen French copy.
 * Copy comes from orchestration/review-2/copy.md and review-3/decisions.md; figures from docs/research.md only.
 *
 * Typography: write plain spaces before `: ; ! ? %` and inside « » — the overlay turns them into
 * no-break spaces (full before : and %, narrow before ; ! ? »). Use `&nbsp;` between a number and
 * its unit, and `&#8239;` (narrow) before % in a giant monospace figure.
 *
 * Element attributes (see StepDef.html): data-b (beat index in the step), data-delay (seconds),
 * data-count / data-decimals (count-up).
 *
 * Text blocks (styled in src/styles/overlay.css, one look per world theme):
 * - `.title`: the slide's idea, as a sentence.
 * - `.kw`: one idea. `<b>` = the keyword or figure (what the audience reads from the room),
 *   `.ctx` = one plain context line under it (what the presenter talks from), optional
 *   `.eyebrow` above it (a year, a season). Once its beat is past, a `.kw` folds to its keyword
 *   (add `.keep` to keep the context line).
 * - `.kws`: a stack of `.kw`; `.stages`: a row of numbered `.kw` columns; `.kpis`: figure tiles.
 * - `.note`: one quieter closing line.
 */
export const STEPS: StepDef[] = [
  // ───────────────────────────────────────────── PROLOGUE
  {
    n: 1,
    chapter: 0,
    world: 'diorama',
    beats: ['s1'],
    layout: 'title',
    textDelay: 1.6,
    html: `
      <p class="kicker">Une présentation</p>
      <h1 class="hero">La pomme de terre<span class="hero-2">et son industrie</span></h1>
      <p class="sub" data-delay="1.2">Étude complète d'un pilier de la civilisation suisse</p>`,
    notes: 'Montre le paquet de chips fermé, pose-le bien en vue. « Ne posez pas de questions. »',
  },

  // ───────────────────────────────────────────── ACTE I — LA POMME DE TERRE
  {
    n: 2,
    chapter: 1,
    world: 'diorama',
    beats: ['s2'],
    layout: 'left',
    html: `
      <h2 class="title">Ni racine, ni fruit : un tubercule</h2>
      <ul class="kws">
        <li class="kw" data-delay="0.6"><b>Famille des Solanacées</b><span class="ctx">cousine de la tomate, de l'aubergine et du poivron</span></li>
        <li class="kw" data-delay="1.4"><b>Une tige qui a gonflé sous terre</b><span class="ctx">pour stocker son énergie (l'amidon)</span></li>
        <li class="kw" data-delay="2.2"><b>Les « yeux » sont des bourgeons</b><span class="ctx">c'est de là que partent les germes</span></li>
        <li class="kw" data-delay="3.0"><b>Ses vrais fruits sont toxiques</b><span class="ctx">de petites baies qui ressemblent à des tomates vertes et poussent après les fleurs · leur poison : la solanine</span></li>
      </ul>`,
    notes: 'Cousine de la tomate. Une tige qui a gonflé sous terre. Fruits = tomates vertes toxiques. « Tout se passe sous la surface. »',
  },
  {
    n: 3,
    chapter: 1,
    world: 'diorama',
    beats: ['s3-dormance', 's3-levee', 's3-floraison', 's3-tuberisation', 's3-recolte'],
    layout: 'top',
    textDelay: 0,
    html: `
      <h2 class="title">On ne plante pas une graine : on plante une patate</h2>
      <ol class="stages">
        <li class="kw" data-b="0" data-delay="0.8"><span class="eyebrow">Hiver</span><b><span class="num">1</span>Dormance</b><span class="ctx">la patate-mère dort, puis se réveille et forme des germes</span></li>
        <li class="kw" data-b="1"><span class="eyebrow">Printemps</span><b><span class="num">2</span>Levée</b><span class="ctx">sol ≥&nbsp;8&nbsp;°C : elle nourrit les premières pousses et racines</span></li>
        <li class="kw" data-b="2"><span class="eyebrow">Début de l'été</span><b><span class="num">3</span>Floraison</b><span class="ctx">fleurs blanches, roses ou violettes · besoin maximal en eau</span></li>
        <li class="kw" data-b="3"><span class="eyebrow">Plein été</span><b><span class="num">4</span>Tubérisation</b><span class="ctx">sous terre, des tiges (les stolons) gonflent d'amidon → les nouvelles patates · la&nbsp;mère se flétrit</span></li>
        <li class="kw" data-b="4"><span class="eyebrow">Automne</span><b><span class="num">5</span>Récolte</b><span class="ctx">le feuillage fane, la peau des nouvelles patates durcit</span></li>
      </ol>`,
    notes: 'On plante une patate-mère, elle se sacrifie. Les stolons gonflent. Laisse la 3D parler.',
  },
  {
    // New bridge step between 3 and 4 (temporary n: the orchestrator renumbers after merging).
    n: 4,
    key: 'bridge-suisse',
    chapter: 1,
    world: 'diorama',
    beats: ['bridge-suisse'],
    layout: 'left',
    html: `
      <h2 class="title">Et quel est le rapport avec la Suisse ?</h2>
      <ul class="kws bridge-suisse">
        <li class="kw" data-delay="1.4"><b>Une plante venue des Andes</b><span class="ctx">originaire du Pérou, à l'autre bout du monde</span></li>
        <li class="kw" data-delay="3.4"><b>Arrivée en Europe au XVI<sup>e</sup> siècle</b><span class="ctx">ramenée d'Amérique du Sud</span></li>
        <li class="kw" data-delay="5.8"><b>Un « pilier suisse »… venu d'ailleurs</b><span class="ctx">importée à l'origine, et pourtant, elle va marquer le pays</span></li>
      </ul>`,
    notes: '« Super, la biologie… mais quel est le rapport avec la Suisse ? À la base, aucun : elle vient du Pérou. Alors comment est-elle devenue un pilier du pays ? »',
  },
  {
    n: 5,
    key: '4',
    chapter: 1,
    world: 'wahlen',
    beats: ['s4-1590', 's4-1697', 's4-wahlen'],
    layout: 'bottom',
    transitionIn: 'filmburn',
    transitionDuration: 1.6,
    html: `
      <div class="archive" data-b="0">
        <span class="year">1590 · Arrivée en Suisse</span>
        <p class="lead">ramenée par des Gardes suisses, selon la tradition</p>
        <p class="ctx">Venue des Andes (Pérou) · d'abord une plante décorative : on l'admire pour ses fleurs, dans les jardins de Bâle</p>
      </div>
      <div class="archive" data-b="1" data-delay="1.4">
        <span class="year">1697 – 1817 · De la fleur à l'assiette</span>
        <p class="lead">longtemps, on s'en méfie : ses baies sont toxiques · on la donne au bétail et aux plus pauvres</p>
        <p class="ctx">1770, famine : pasteurs et Société économique de Berne poussent les paysans à la planter · 1816, « l'année sans été » : elle devient l'aliment de base</p>
      </div>
      <div class="archive" data-b="2" data-delay="0.26">
        <span class="year">1940–1945 · Plan Wahlen</span>
        <p class="lead">la Suisse est encerclée par les pays de l'Axe : il faut éviter la famine</p>
        <p class="ctx">« Bataille des champs » de l'agronome F.&nbsp;T.&nbsp;Wahlen · parcs, pelouses et terrains de foot deviennent des champs de patates</p>
      </div>`,
    notes: [
      '1590 : jolie plante à Bâle.',
      '« En 1590 on admire ses fleurs, mais personne n\'ose la manger. Ce sont les famines qui font basculer la Suisse : 1770, puis l\'année sans été en 1816. »',
      '1940 : Suisse encerclée, Bataille des champs.',
    ],
  },
  {
    n: 6,
    key: '5',
    chapter: 1,
    world: 'diorama',
    beats: ['s5'],
    layout: 'right',
    transitionIn: 'filmburn',
    transitionDuration: 1.4,
    html: `
      <p class="eyebrow">En Suisse, aujourd'hui</p>
      <div class="kw figure">
        <p class="big"><span data-count="45">45</span>&nbsp;kg <span class="unit">/ habitant / an</span></p>
        <span class="ctx">c'est ce que chaque Suisse en mange, en moyenne</span>
      </div>
      <ul class="kws">
        <li class="kw" data-delay="1.2"><b>~11&nbsp;000 hectares cultivés</b><span class="ctx">surtout dans les cantons de Berne et de Vaud</span></li>
        <li class="kw" data-delay="2.0"><b>70 à 80 % produits en Suisse</b><span class="ctx">le pays couvre lui-même la majeure partie de sa consommation</span></li>
      </ul>
      <p class="dishes" data-delay="2.8">Rösti · Raclette · Gratin · Frites · Chips…</p>`,
    notes: '« Mais il y a un sommet absolu à l\'évolution de la pomme de terre en Suisse… »',
  },
  {
    // New bridge step between 5 and 6, end of act I (temporary n: the orchestrator renumbers).
    n: 7,
    key: 'bridge-sommet',
    chapter: 1,
    world: 'diorama',
    beats: ['bridge-sommet'],
    layout: 'left',
    html: `
      <h2 class="title">Parmi toutes ses formes… il y a un sommet.</h2>
      <ul class="kws bridge-sommet">
        <li class="kw" data-delay="0.5"><b>Rösti, raclette, gratin</b><span class="ctx">les grands classiques de nos 45&nbsp;kg par an</span></li>
        <li class="kw" data-delay="2.6"><b>Mais une forme règne sur tous les apéros</b><span class="ctx">la chip : fine, salée, au paprika</span></li>
        <li class="kw" data-delay="5.0"><b>En Suisse, elle a un seul nom…</b><span class="ctx">une entreprise familiale, n°&nbsp;1 du pays</span></li>
      </ul>`,
    notes: '« Rösti, raclette, gratin, très bien… mais soyons honnêtes : le vrai sommet de la patate en Suisse, c\'est la chip. Et chez nous, la chip a un seul nom… » (Espace → logo.)',
  },

  // ───────────────────────────────────────────── ACTE II — L'EMPIRE ZWEIFEL
  {
    n: 8,
    key: '6',
    chapter: 2,
    world: 'studio',
    beats: ['s6-1898', 's6-meier', 's6-1958', 's6-dragon'],
    layout: 'left',
    transitionIn: 'redbeam',
    transitionDuration: 1.5,
    textDelay: 1.05,
    html: `
      <h2 class="brand"><span class="logo" aria-label="Zweifel">ZWEIFEL</span></h2>
      <ol class="kws entries">
        <li class="kw" data-b="0" data-delay="0.6"><span class="eyebrow">1898</span><b>Du vin et du jus de pomme</b><span class="ctx">les frères Emil et Paul Zweifel ouvrent un commerce de boissons à Zurich-Höngg</span></li>
        <li class="kw" data-b="1" data-delay="1.05"><span class="eyebrow">Années 50</span><b>Des chips… pour donner soif</b><span class="ctx">Hans Meier, un cousin de la famille Zweifel (pas un fondateur), frit des chips dans une grande poêle, à la ferme : des chips salées donnent soif aux clients, qui achètent plus de jus de&nbsp;pomme</span></li>
        <li class="kw" data-b="2" data-delay="0.5"><span class="eyebrow">1958</span><b>Naissance des chips Zweifel</b><span class="ctx">après le décès de Hans Meier, la famille Zweifel reprend l'activité</span></li>
        <li class="kw" data-b="3" data-delay="1.35"><span class="eyebrow">1960</span><b>Le « Gentil Dragon »</b><span class="ctx">le surnom affectueux de la première friteuse entièrement automatique de Zweifel : <strong class="nw">180&nbsp;kg de chips par heure</strong></span></li>
      </ol>
      <p class="source credit" data-delay="1.2">Logo et emballage © Zweifel Chips &amp; Snacks AG, cités à titre d'illustration</p>`,
    notes: [
      '1898 : les frères Emil et Paul Zweifel vendent du vin et du jus de pomme à Zurich.',
      'D\'après Zweifel, Hans Meier (cousin de Heinrich Zweifel, la 2e génération) faisait des chips pour donner soif et vendre plus de jus de pomme. Le slogan : « Chips gänd Durscht, Moscht löscht dä Durscht ! »',
      'Hans Meier meurt, la famille reprend : la marque Zweifel naît en 1958.',
      '1960 : le Gentil Dragon, 180 kg de chips par heure.',
    ],
  },
  {
    n: 9,
    key: '7',
    chapter: 2,
    world: 'studio',
    beats: ['s7-map', 's7-stats'],
    layout: 'hud',
    textDelay: 0.15,
    html: `
      <div class="locator kws" data-b="0">
        <div class="kw" data-delay="1.4"><b>Usine : Spreitenbach</b><span class="ctx">en Argovie · 70 % des Suisses vivent à moins d'une heure de route de l'usine</span></div>
        <div class="kw" data-delay="3.2"><span class="eyebrow">Depuis 1962 · le « Service Frais »</span><b>Zweifel livre <span class="nw">lui-même</span> les magasins</b><span class="ctx">pas de grossiste : ~150 conseillers Zweifel passent <span class="nw">eux-mêmes</span> dans ~14&nbsp;000 magasins : ils livrent, remplissent les rayons et reprennent les vieux paquets → des chips toujours fraîches</span></div>
      </div>
      <div class="kpis" data-b="1">
        <div class="kpi kw" data-delay="0.2"><b><span data-count="315.5" data-decimals="1">315,5</span>&nbsp;M&nbsp;CHF</b><span class="ctx">de chiffre d'affaires par an</span></div>
        <div class="kpi kw" data-delay="0.5"><b>~<span data-count="55">55</span> %</b><span class="ctx">du marché suisse des chips et apéritifs salés : n°&nbsp;1</span></div>
        <div class="kpi kw" data-delay="0.8"><b><span data-count="100">100</span> % familiale</b><span class="ctx">3<sup>e</sup> génération</span></div>
        <div class="kpi kw" data-delay="1.1"><b>&gt;&nbsp;<span data-count="400">400</span> agriculteurs</b><span class="ctx">suisses cultivent pour Zweifel des patates spéciales chips (variétés <span class="nw">Lady Claire</span>, Thalessa…)</span></div>
        <div class="kpi kw" data-delay="1.4"><b>20&nbsp;000 à 27&nbsp;000&nbsp;t</b><span class="ctx">de pommes de terre transformées en chips chaque année</span></div>
        <div class="kpi kw" data-delay="1.7"><b>Jusqu'à <span data-count="45">45</span>&nbsp;t</b><span class="ctx">de chips produites par jour</span></div>
      </div>`,
    notes: [
      'Spreitenbach : tout le pays à portée de camion. Service Frais = le service de livraison maison de Zweifel : pas de grossiste, ses propres conseillers remplissent les rayons.',
      'Choisis deux ou trois chiffres : n° 1 du marché, 100 % familiale, > 400 agriculteurs suisses (Lady Claire, Thalessa, Sorentina).',
    ],
  },
  {
    n: 10,
    key: '8',
    chapter: 2,
    world: 'studio',
    beats: ['s8-wash', 's8-slice', 's8-fry', 's8-season', 's8-bag'],
    layout: 'top',
    textDelay: 0.48,
    html: `
      <h2 class="title">De la terre au croustillant</h2>
      <ol class="stages">
        <li class="kw" data-b="0" data-delay="0.4"><b><span class="num">1</span>Lavage &amp; épluchage</b><span class="ctx">on enlève la terre et la peau</span></li>
        <li class="kw" data-b="1" data-delay="0.4"><b><span class="num">2</span>Tranchage ~1&nbsp;mm</b><span class="ctx">ultra-fin, puis rinçage de l'amidon en trop</span></li>
        <li class="kw" data-b="2" data-delay="0.4"><b><span class="num">3</span>Friture</b><span class="ctx">dans de l'huile de colza suisse</span></li>
        <li class="kw" data-b="3" data-delay="0.4"><b><span class="num">4</span>Assaisonnement</b><span class="ctx">sel des Alpes (Salines de Bex, Vaud) &amp; paprika</span></li>
        <li class="kw" data-b="4" data-delay="0.5"><b><span class="num">5</span>Ensachage</b><span class="ctx">sous atmosphère protectrice… (on y revient)</span></li>
      </ol>
      <div class="callout" data-b="1" data-delay="1.6"><span class="fig">1&nbsp;mm</span><span class="ctx">ultra-fine… et ultra-fragile</span></div>`,
    notes: [
      'On lave, on épluche.',
      '1 millimètre : ultra-fine… et ultra-fragile.',
      'Friture dans l\'huile de colza suisse.',
      'Sel des Alpes (Bex) et paprika.',
      'Ensachage « sous atmosphère protectrice » : on y revient.',
    ],
  },
  {
    n: 11,
    key: '9',
    chapter: 2,
    world: 'studio',
    beats: ['s9', 's9-probleme'],
    layout: 'bottom',
    textDelay: 3.15,
    html: `
      <h1 class="product">ZWEIFEL PAPRIKA</h1>
      <p class="sub" data-delay="0.8">Le sommet de l'ingénierie suisse.</p>
      <p class="note" data-b="1" data-delay="0.9">… mais il a un problème.</p>`,
    notes: [
      'Un chef-d\'œuvre national. Laisse le paquet à l\'écran.',
      '(pause) …mais il a un problème.',
    ],
  },

  // ───────────────────────────────────────────── ACTE III — LE SCANDALE
  {
    n: 12,
    key: '10',
    chapter: 3,
    world: 'forensic',
    beats: ['s10-scan', 's10-verdict'],
    layout: 'hud',
    transitionIn: 'powercut',
    transitionDuration: 1.8,
    textDelay: 1.6,
    html: `
      <h2 class="case">Le scandale du paquet à moitié vide</h2>
      <div class="hud-col">
        <div class="scan drop" data-b="0">
          <p class="status" data-delay="0.3">Audit : combien de vide dans un paquet ?</p>
          <div class="kw" data-delay="0.9"><b>Tout le monde l'a vécu</b><span class="ctx">on ouvre un paquet de chips… et il est à moitié vide</span></div>
        </div>
        <div class="verdict" data-b="1">
          <p class="giant alert"><span data-count="43">43</span>&#8239;%</p>
          <p class="lead">du volume d'un paquet de chips est vide, en moyenne</p>
          <div class="kw" data-delay="1.0"><b>Mesuré en 2018</b><span class="ctx">étude du site de cuisine Kitchen Cabinet Kings sur de grandes marques · un paquet classique : 40 à 50 % de vide</span></div>
          <p class="quote" data-delay="2.2"><span class="soft">Le reproche, en une phrase :</span> « On nous vend de l'air au prix du paprika ! »</p>
        </div>
      </div>`,
    notes: '« Ils se foutent de nous, ils nous vendent de l\'air ! »',
  },
  {
    n: 13,
    key: '11',
    chapter: 3,
    world: 'forensic',
    beats: ['s11'],
    layout: 'center',
    html: `
      <p class="evidence">Vérifions avec un vrai paquet Zweifel</p>
      <p class="sub" data-delay="0.8">On l'ouvre en direct… et on regarde le niveau.</p>`,
    notes: 'Sors le vrai paquet, ouvre-le devant tout le monde (pschhh), incline-le vers eux : « Jusqu\'où montent les chips dans celui-ci ? »',
  },

  // ───────────────────────────────────────────── ACTE IV — LA RÉVÉLATION SCIENTIFIQUE
  {
    n: 14,
    key: '12',
    chapter: 4,
    world: 'lab',
    beats: ['s12-n2', 's12-crash'],
    layout: 'top',
    transitionIn: 'nitrogen',
    transitionDuration: 1.8,
    html: `
      <h2 class="title">Ce vide n'est pas une arnaque : il protège les chips</h2>
      <div class="cols">
        <div class="kw" data-b="0" data-delay="0.8"><b>Pas de l'air : de l'azote (N₂)</b><span class="ctx">un gaz neutre, sans odeur ni goût · l'oxygène de l'air est chassé : il en reste moins de 1 %</span></div>
        <div class="kw" data-b="0" data-delay="2.0"><b>Mission 1 : garder les chips fraîches</b><span class="ctx">avec si peu d'oxygène, l'huile rancit beaucoup moins vite : la chip reste croustillante des mois</span></div>
        <div class="kw" data-b="1" data-delay="0.2"><b>Mission 2 : amortir les chocs</b><span class="ctx">le gaz fait coussin pendant le transport : il amortit les chocs</span></div>
      </div>
      <p class="note" data-b="1" data-delay="3.2">Son nom dans l'industrie : <b>le « vide fonctionnel »</b> · on achète un poids en grammes, pas un volume</p>
      <div class="bays" data-b="1" data-delay="0.6">
        <div class="kw bad"><b>Rempli à 100 %</b><span class="ctx">chips en miettes</span></div>
        <div class="kw good"><b>Avec coussin d'azote</b><span class="ctx">chips intactes</span></div>
      </div>`,
    notes: 'Ce n\'est même pas de l\'air : c\'est de l\'azote. Laisse le crash-test exploser. « Sans ce vide, vous achetez de la poudre de paprika. »',
  },

  // ───────────────────────────────────────────── ACTE V — CONCLUSION (le plot twist)
  {
    n: 15,
    key: '14',
    chapter: 5,
    world: 'intimate',
    beats: ['s14-top', 's14-fill', 's14-agenda', 's14-choc'],
    layout: 'right',
    transitionIn: 'fade',
    transitionDuration: 0.7,
    textDelay: 0.6,
    html: `
      <div class="page top" data-b="0"><div class="sheet">
        <h2>Donc, trop remplir un paquet de chips… mauvaise idée.</h2>
        <ul>
          <li data-delay="0.9"><b>On vient de le voir</b><span class="dim">ce vide n'est pas du gaspillage : il protège les chips</span></li>
          <li data-delay="1.8"><b>Tant qu'il reste de la marge</b><span class="dim">les chips encaissent le voyage sans casser</span></li>
        </ul>
      </div></div>
      <div class="page fill" data-b="1"><div class="sheet">
        <div class="swap">
          <h2 class="first" data-delay="0.3"><span>On ajoute une poignée… puis une autre…</span></h2>
          <h2 class="then" data-delay="6.9">Et si notre vie fonctionnait comme un paquet de chips ?</h2>
        </div>
        <ul>
          <li data-delay="8.0"><b>Un paquet a besoin de vide</b><span class="dim">sans espace libre, au premier choc, tout casse</span></li>
          <li data-delay="9.1"><b>Et pourtant, on la remplit à ras bord</b><span class="dim">cours, travail, projets, mails, ménage… dès qu'il reste un peu d'espace, on le comble</span></li>
        </ul>
      </div></div>
      <div class="page agenda" data-b="2"><div class="sheet">
        <h2 data-delay="1.3">En fait, ce paquet rempli à 100 %, c'est notre semaine.</h2>
        <ul>
          <li data-delay="2.6"><b>Pleine du lundi au dimanche</b><span class="dim">cours, travail, projets, délais, ménage : aucun créneau pour souffler</span></li>
          <li data-delay="3.7"><b>Et ça déborde dans la tête</b><span class="dim">même quand on s'arrête, la liste continue de tourner</span></li>
        </ul>
      </div></div>
      <div class="page choc" data-b="3"><div class="sheet">
        <h2 data-delay="3.3">Sans marge, on devient fragile.</h2>
        <ul>
          <li data-delay="4.6"><b>Le temps, mais aussi la tête</b><span class="dim">surchargés sans pause, on n'a plus de réserve pour encaisser</span></li>
          <li data-delay="5.7"><b>Au moindre imprévu, tout peut s'écrouler</b><span class="dim">comme un paquet trop rempli, au premier petit choc</span></li>
        </ul>
      </div></div>`,
    notes: [
      '« Donc scientifiquement, on a compris : remplir un paquet jusqu\'en haut, c\'est une très mauvaise idée. Mais regardons ce qui se passe quand on commence à le remplir… »',
      '« On rajoute une poignée… un cours, un projet, un rendu, un truc le soir, un truc le week-end. Dès qu\'il reste un peu d\'air, on culpabilise et on le remplit… »',
      '« Ce paquet rempli à 100 %, c\'est exactement notre semaine. Du lundi au dimanche, tout est collé bord à bord — dans l\'agenda, et dans la tête. »',
      '« Le problème, ce n\'est pas juste le manque de temps : ça nous rend fragiles, aussi dans la tête. Quand il n\'y a plus de marge, il suffit d\'un tout petit truc… » (pause pendant que le paquet cède) « Et ce n\'est pas qu\'une image… »',
    ],
  },
  {
    n: 16,
    key: '16',
    chapter: 5,
    world: 'intimate',
    beats: ['s16'],
    layout: 'left',
    html: `
      <p class="giant"><span data-count="30.3" data-decimals="1">30,3</span> %</p>
      <p class="line">des actifs en Suisse se disent émotionnellement épuisés</p>
      <p class="source" data-delay="1.2">Job Stress Index 2022 — Promotion Santé Suisse</p>
      <p class="line strong" data-delay="3.2">Les jeunes actifs en première ligne.</p>
      <p class="source" data-delay="3.6">Baromètre Conditions de travail — Travail.Suisse / BFH</p>`,
    notes: 'Près d\'un actif sur trois en Suisse se dit émotionnellement épuisé, et notre génération est en première ligne. C\'est le moment de ta touche perso (master, rythme, début de carrière) : « Personne ne vous dira jamais : c\'est bon, t\'en fais assez. » Puis : « Alors, comment on protège son paquet ? »',
  },
  {
    n: 17,
    key: '17',
    chapter: 5,
    world: 'intimate',
    beats: ['s17-air', 's17-film', 's17-crisp'],
    layout: 'right',
    html: `
      <h2 class="title">Protéger son paquet</h2>
      <ol class="kws">
        <li class="kw keep" data-b="0" data-delay="1.6"><b><span class="num">1</span>Réserve-toi du temps libre</b><span class="ctx">ton « vide fonctionnel », sans culpabilité : ta marge pour respirer et encaisser</span></li>
        <li class="kw keep" data-b="1" data-delay="0.6"><b><span class="num">2</span>Entretiens ton film protecteur</b><span class="ctx">comme le sachet qui garde l'azote dedans : tes limites, savoir dire non, couper, déconnecter</span></li>
        <li class="kw keep" data-b="2" data-delay="0.6"><b><span class="num">3</span>Évite l'oxydation</b><span class="ctx">garde ce qui te rend croustillant : les gens, les rires, le présent</span></li>
      </ol>`,
    notes: [
      'Un : du vrai temps libre dans la semaine, sans culpabilité.',
      'Deux : vos limites. Savoir dire non, couper le soir.',
      'Trois : ce qui vous rend croustillants. Les gens, les rires… les soirées comme celle-ci.',
    ],
  },
  {
    n: 18,
    key: '18',
    chapter: 5,
    world: 'intimate',
    beats: ['s18'],
    layout: 'center',
    textDelay: 4.5,
    html: `
      <p class="final">Laissez toujours assez d'air dans votre paquet.</p>
      <p class="aside" data-delay="1.35">— dans votre agenda, dans votre vie —</p>
      <p class="sub" data-delay="2.9">(Et merci d'être mon azote ce soir.)</p>`,
    notes: 'Fais passer le paquet. « Et maintenant, mangez les chips. »',
  },
];

export const CHAPTERS = [
  { n: 0, title: 'Prologue', firstStep: 1 },
  { n: 1, title: 'I · La pomme de terre', firstStep: 2 },
  { n: 2, title: 'II · L\'empire Zweifel', firstStep: 8 },
  { n: 3, title: 'III · Le scandale', firstStep: 12 },
  { n: 4, title: 'IV · La révélation scientifique', firstStep: 14 },
  { n: 5, title: 'V · Conclusion', firstStep: 15 },
];
