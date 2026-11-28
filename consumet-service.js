const { randomUUID } = require('crypto');

const PROVIDERS = ['AnimeUnity', 'AnimePahe', 'Hianime', 'AnimeKai'];
const isReze = item => /chainsaw\s*man/i.test(Object.values(item?.title || {}).join(' ')) && /reze/i.test(Object.values(item?.title || {}).join(' '));

function deadline(work, milliseconds = 18000) {
  let timer;
  return Promise.race([Promise.resolve().then(work), new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Zdroj neodpověděl včas.')), milliseconds);
  })]).finally(() => clearTimeout(timer));
}

// Use Electron's certificate and proxy handling. TLS verification stays enabled.
function installElectronTransport(net) {
  const axios = require('axios');
  axios.defaults.adapter = async config => {
    const headers = {}; let referrer;
    for (const [key, value] of Object.entries(config.headers?.toJSON?.() || config.headers || {})) {
      if (/^referer$/i.test(key)) {referrer=String(value);continue;}
      if (value != null && /^(accept|accept-language|content-type|user-agent|origin|x-requested-with|authorization)$/i.test(key)) headers[key] = String(value);
    }
    const response = await net.fetch(axios.getUri(config), {
      method: config.method?.toUpperCase() || 'GET', headers, ...(referrer ? {referrer} : {}),
      ...(config.data ? { body: config.data } : {}),
      signal: AbortSignal.timeout(Math.min(config.timeout || 15000, 18000))
    });
    const result = { data: config.responseType === 'arraybuffer' ? Buffer.from(await response.arrayBuffer()) : await response.text(),
      status: response.status, statusText: response.statusText, headers: Object.fromEntries(response.headers), config, request: null };
    if (config.validateStatus && !config.validateStatus(response.status)) throw new axios.AxiosError(`HTTP ${response.status}`, 'ERR_BAD_RESPONSE', config, null, result);
    return result;
  };
}

class ConsumetService {
  constructor({ providers, getAnime }) {
    this.providers = providers;
    this.getAnime = getAnime;
    this.candidates = new Map();
    this.episodes = new Map();
    this.anime = null;
    this.searching = null;
  }
  async reze() {
    if (!this.anime) {
      const anime = await deadline(() => this.getAnime(), 20000);
      if (!anime || !Number.isSafeInteger(anime.id) || anime.format !== 'MOVIE' || !isReze(anime)) throw new Error('AniList nevrátil správný film Reze Arc.');
      this.anime = anime;
    }
    return this.anime;
  }
  async search() {
    if (this.searching) return this.searching;
    this.searching = this.searchAll().finally(() => { this.searching = null; });
    return this.searching;
  }
  async searchAll() {
    const anime = await this.reze();
    this.candidates.clear(); this.episodes.clear();
    const statuses = await Promise.all(PROVIDERS.map(async name => {
      try {
        const provider = this.providers(name);
        let found = await deadline(() => provider.search('Chainsaw Man Reze'));
        let results = (found.results || []).filter(item => /chainsaw/i.test(String(item.title)) && /reze/i.test(String(item.title)));
        if (!results.length) {
          found = await deadline(() => provider.search('Chainsaw Man'));
          results = (found.results || []).filter(item => /chainsaw/i.test(String(item.title)) && /reze/i.test(String(item.title)));
        }
        const matches = results.slice(0, 6).map(item => {
          const key = randomUUID();
          const language = name === 'AnimeUnity' ? (item.subOrDub === 'dub' ? 'Italský dabing' : 'Japonský zvuk · italské titulky') : '';
          const candidate = { key, provider: name, providerId: String(item.id), title: String(item.title), image: item.image || '', type: item.type || '', year: item.releaseDate || '', language };
          this.candidates.set(key, candidate);
          return candidate;
        });
        return { provider: name, matches, error: matches.length ? null : 'Reze Arc nebyl v odpovědi poskytovatele nalezen.' };
      } catch (error) {
        let message=error.message;
        if(/Cannot read properties|\.map is not a function/i.test(message)) message='Poskytovatel vrátil neplatnou odpověď. Jeho vyhledávání nyní není dostupné.';
        return { provider: name, matches: [], error: message };
      }
    }));
    return { anime, statuses };
  }
  async info(key) {
    const candidate = this.candidates.get(key);
    if (!candidate) throw new Error('Neplatný výběr filmu. Obnov hledání.');
    const anime = await this.reze();
    const info = await deadline(() => this.providers(candidate.provider).fetchAnimeInfo(candidate.providerId), 25000);
    const linkedId = Number(info.alID || info.anilistId);
    if (linkedId && linkedId !== anime.id) throw new Error('Poskytovatel vrátil jiné anime než Reze Arc.');
    if (!info.episodes?.length) throw new Error('Film je v katalogu zdroje, ale nemá dostupné epizody ani video.');
    const episodes = info.episodes.map(item => {
      const episodeKey = randomUUID();
      const episode = { key: episodeKey, id: String(item.id), number: Number(item.number) || 1, title: item.title || 'Reze Arc · celý film', candidate: key, provider: candidate.provider };
      this.episodes.set(episodeKey, episode);
      return episode;
    });
    return { candidate, episodes };
  }
  async sources(key) {
    const episode = this.episodes.get(key);
    if (!episode) throw new Error('Neplatný výběr epizody.');
    const result = await deadline(() => this.providers(episode.provider).fetchEpisodeSources(episode.id), 35000);
    let sources = (result.sources || []).filter(source => !source.isDASH && /^https:\/\//i.test(source.url));
    // AnimeUnity's rendition URLs contain video only. The master also carries audio;
    // let HLS.js switch its levels while keeping the audio rendition attached.
    if (episode.provider === 'AnimeUnity') {
      const master = sources.find(source => source.quality === 'default');
      if (master) sources = [{ ...master, quality: 'Automaticky' }];
    }
    if (!sources.length) throw new Error('Zdroj neposkytl žádné přehratelné video.');
    return { ...result, sources, episode, anime: await this.reze() };
  }
}

module.exports = { ConsumetService, installElectronTransport, isReze, deadline };
