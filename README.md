# Matyx

Osobní desktopová anime aplikace pro Windows. Živý katalog z AniListu, vlastní přehrávač s volbou **japonský dabing + EN titulky** nebo **anglický dabing + EN titulky**, doporučení na míru, kalendář epizod, synchronizace s AniList účtem a interaktivní neonové UI.

![Matyx](preview.png)

---

## 📥 Stažení a instalace

1. Otevři sekci **[Releases](../../releases)** a stáhni nejnovější verzi:
   - **`Matyx-Setup-x.y.z.exe`** – instalátor (vytvoří zástupce na ploše a ve Startu), **doporučeno**,
   - **`Matyx-Portable-x.y.z.exe`** – nic se neinstaluje, stačí spustit.
2. Spusť stažený soubor.
3. Windows může ukázat modré okno **„Systém Windows ochránil váš počítač“** (SmartScreen) – aplikace není digitálně podepsaná.
   Klikni na **Další informace** → **Přesto spustit**.

Aktualizace: stáhni novější Setup z Releases a nainstaluj přes starou verzi. Nastavení, historie i přihlášení zůstanou zachované.

---

## 🔗 Připojení AniList účtu

Bez přihlášení funguje katalog, vyhledávání i přehrávání. Po připojení AniListu navíc uvidíš svou knihovnu, statistiky a oblíbené, sekce **„Pro &lt;tvoje jméno&gt;“** ti začne doporučovat anime podle tvého vkusu a postup sledování se bude sám zapisovat na AniList.

Připojení se dělá jen jednou a trvá asi 2 minuty.

### Krok 1 – vytvoř si AniList aplikaci (jen poprvé)

1. Přihlas se na **[anilist.co](https://anilist.co)**.
2. Otevři **[anilist.co/settings/developer](https://anilist.co/settings/developer)** a klikni na **Create New Client**.
3. Vyplň:
   - **Name:** cokoli, např. `Matyx`
   - **Redirect URL:** přesně tohle (zkopíruj celé):
     ```
     https://anilist.co/api/v2/oauth/pin
     ```
4. Klikni na **Save**. V seznamu se objeví tvoje aplikace a u ní **ID** (číslo, např. `23456`) – to je tvoje **Client ID**.

### Krok 2 – propoj Matyx

1. V Matyx klikni vpravo nahoře na **Připojit AniList** (nebo vlevo na **Import / Sync**).
2. Do pole **Client ID** vlož číslo z kroku 1 a klikni na **1. Otevřít autorizaci AniList**.
3. V prohlížeči se otevře AniList – klikni na **Authorize**.
4. Zobrazí se dlouhý **token** – celý ho zkopíruj (`Ctrl` + `A`, `Ctrl` + `C`).
5. Vrať se do Matyx, vlož ho do pole **Access token** a klikni na **2. Připojit a synchronizovat**.

Hotovo – vpravo nahoře uvidíš svůj avatar a jméno.

> 🔒 Token je uložený šifrovaně ve Windows (Electron `safeStorage`), nikam se neposílá kromě AniListu.
> Odpojení: v okně připojení klikni na **Odpojit AniList účet**. Token můžeš kdykoli zneplatnit i na [anilist.co/settings/apps](https://anilist.co/settings/apps).

### Když něco nejde

| Problém | Řešení |
| --- | --- |
| Po kliknutí na *Authorize* se nezobrazí token | V nastavení AniList aplikace zkontroluj, že Redirect URL je **přesně** `https://anilist.co/api/v2/oauth/pin`. |
| „Nejdřív vlož číselné Client ID“ | Vlož jen číslo **ID**, ne *Client Secret* ani název. |
| Token je odmítnut | Zkopíruj ho celý (je velmi dlouhý) a bez mezer na začátku/konci. Případně autorizaci zopakuj. |

---

## ▶️ Přehrávač

- Pod videem vedle názvu přepínáš **JP dabing + EN titulky** ↔ **EN dabing + EN titulky**. Volba se pamatuje pro každé anime zvlášť.
- Když díl anglický dabing nemá, automaticky se pustí japonská verze (tlačítko dabingu se přeškrtne).
- Tlačítko **CC** nebo klávesa `C` zapíná/vypíná titulky; vzhled titulků (velikost, barva, pozadí) je pod ⚙.
- Pozice sledování se ukládá u každé epizody, takže můžeš kdykoli pokračovat.
- Když zdroj videa selže, přehrávač sám zkusí jiný a naváže na stejném místě.

---

## ⌨️ Klávesové zkratky

**Aplikace**

| Klávesa | Akce |
| --- | --- |
| `Ctrl` + `K` | rychlá paleta – hledání anime a příkazy |
| `/` | hledání |
| `←` `→` | přepínání hlavního banneru |
| `R` | náhodné anime |
| `F` | oblíbené (domovská stránka) |
| `1`–`6` | sekce |
| `?` | nápověda |

**Přehrávač**

| Klávesa | Akce |
| --- | --- |
| `Mezerník` | přehrát / pauza |
| `←` `→` | ±5 sekund |
| `↑` `↓` | hlasitost |
| `C` | titulky zap/vyp |
| `F` / `F11` | celá obrazovka |
| `Esc` | zpět |

Efekty rozhraní lze v paletě (`Ctrl` + `K`) přepnout na *Plné / Lehké / Vypnuté*.

---

## 🛠️ Pro vývojáře

Potřebuješ [Node.js](https://nodejs.org) 20 nebo novější.

```
npm install
npm start
```

**Sestavení EXE**

- **Lokálně:** dvojklik na `BUILD.cmd` → výsledek je ve složce `dist/`.
- **Na GitHubu:** workflow `.github/workflows/build.yml`
  - ručně: *Actions* → *Build Windows EXE* → *Run workflow* (EXE je v artefaktech běhu),
  - release: `git tag v1.0.1` a `git push origin v1.0.1` → EXE se přiloží k novému Release.
  - Před novou verzí zvyš `"version"` v `package.json`.

**Testy:** `npm run test:dub`, `npm run test:consumet`, `npm run test:player` a další skripty `test:*` v `package.json`.

---

## Funkce

- živý trending, populární, nejlépe hodnocené a nové anime z AniList GraphQL API,
- vyhledávání, detail anime, žánry, studia, kalendář nadcházejících epizod,
- AniList OAuth – profil, knihovna, statistiky, postup a oblíbené,
- osobní doporučení podle tvého vkusu a hodnocení,
- vlastní přehrávač s JP / EN dabingem, anglickými titulky, přeskakováním intra a automatickým dalším dílem,
- upozornění na nové díly sledovaných anime,
- pořadí sérií a filmů, vlastní seznamy, historie a pokračování ve sledování.
