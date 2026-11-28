# Matyx: vlastní přehrávač JP / EN

Anime otevři kliknutím na plakát v katalogu, knihovně nebo historii.
Přehrávač ověří vybraný titul podle AniList ID, dohledá odpovídající
zdroj automaticky a rovnou zobrazí epizody. Pokud zdroj nevrátí
seznam dílů, vyzkouší další odpovídající zdroj. Video spustíš výběrem dílu. Rychlé tlačítko nahoře otevírá Frieren.

Výchozí kombinace je **japonský zvuk + anglické titulky**. Anglická
stopa se automaticky zapíná. Zdroje s jiným dostupným jazykem titulků
nebo anglickým dabingem se nepoužijí jako náhrada. Původní neověřené
čínské/korejské audio se neoznačuje jako japonské.

Vyhledávání používá pět zdrojů: AnimeParadise, AniZone, AnimeGG,
AnimeDunya a AnimeX. AnimeDunya páruje titul přes MAL ID; AnimeX přes
AniList ID. Nové zdroje vyžadují externí anglickou titulkovou stopu.
V levém panelu můžeš zdroje rozbalit a ručně vybrat alternativu, pokud některý titul
nebo epizoda není u prvního dostupná. Pokud selže získání videa nebo
přehrávání média, aplikace automaticky zkusí jiný zdroj stejného anime
a stejného čísla epizody. Již nefunkční zdroje v tomto pokusu neopakuje. Nefunkční AnimePahe, MegaPlay,
Gogoanime, HiAnime a AnimeKai nejsou ve výchozím seznamu.

AniZone vyžaduje explicitní japonskou audio stopu v HLS a plné anglické
externí titulky (nikoli pouze „Forced“). SRT a ASS se převádějí do WebVTT;
u ASS se zachovává časování a text, nikoli původní typografie a efekty. Přehrávač vybere japonskou stopu
i u vícejazyčného videa. AnimeGG používá pouze subbed epizody s anglickými
titulky v obraze; možnost změny titulků proto u něj není dostupná.

## Ovládání

- Přehrát / pauza, posun, hlasitost, dostupné kvality a titulky.
- Předchozí / další epizoda a filtrování dlouhých seznamů epizod.
- Samostatná pozice pro každé anime a epizodu, uložená v playback.json
  v uživatelském profilu aplikace.
- Fullscreen přes tlačítko, dvojklik, F nebo F11 otevře přímo video
  s ovládáním přes HTML Fullscreen API. Katalog, hlavička, postranní
  panely ani systémová lišta nejsou součástí zobrazené plochy.
- Ovládání ve fullscreenu zmizí po 2,5 sekundách a vrátí se pohybem
  myši. Při pauze a ovládání klávesnicí zůstává dostupné.
- Esc nejprve opustí fullscreen; další Esc zavře přehrávač.

## Ověření 16. 10. 2026

Skutečné video včetně zvukové stopy bylo přehráno u Frieren, Naruto
 a Demon Slayer. U Frieren bylo navíc ověřeno načtení anglických
 titulků, zapnutá stopa, posun a video fullscreen 1920 × 1080,
 automatické skrytí ovládání a návrat přes Esc / F11.

Zdroj vrátil seznamy epizod pro následující příklady:

| Anime | Epizody ve zdroji |
| --- | ---: |
| Frieren | 28 |
| Naruto | 220 |
| One Piece | 1180 |
| Attack on Titan | 25 |
| Chainsaw Man | 12 |
| Demon Slayer | 26 |

To jsou ověřené seznamy, nikoli test přehrání všech 1491 epizod.
Vyhledávání funguje obecně pro další tituly z AniListu; dostupnost
konkrétní série a epizody určuje poskytovatel.

Reze Arc byl nalezen přes AniZone s japonskou audio stopou a plnými
anglickými titulky. Dostupnost zdrojů se může měnit; nalezený katalog
není zárukou dostupnosti každého videa.

`npm run test:consumet` ověřuje párování názvů a sérií, jazykové
filtry, normalizaci zdrojů, práci s HLS a síťovou bránu. Izolované
Electron testy dále ověřily fullscreen, ovládání, výpadky zdrojů,
přechod na další epizodu a obnovení správné samostatné pozice.

Nové zdroje: živě ověřené přehrávání Reze Arc přes AniZone a Bocchi the Rock
přes AnimeGG (720p). Frieren byl přehrán přes AniZone s anglickými
ASS titulky; seznam obsahoval všech 28 epizod včetně stránkování.
Při výběru ASS stop se ověřují dialogy, protože některá vydání mají
opačně označený příznak forced u plných titulků a u písní/nápisů.

## Rozšíření zdrojů

Přes AnimeDunya i AnimeX bylo ověřeno skutečné přehrání Frieren včetně
zvuku a zapnutých anglických titulků. AnimeX při testu vrátil 1080p.
AnimeDunya vrátil 28 skutečně uvedených epizod. Seznam AnimeX vychází
z počtu dílů v AniListu; dostupnost konkrétního videa se ověřuje až při
spuštění epizody. Nejde o záruku dostupnosti všech titulů nebo dílů.
