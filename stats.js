import { getMedian, getStdDev, getRuntimeMinutes } from './utils.js';
import { fetchDirectorImage, fetchActorImage } from './tmdb.js';

export let fetchAllMovies = null;

export function setStatsDependencies(deps) {
    ({ fetchAllMovies } = deps);
}

let genreChartInstance = null;
let ratingChartInstance = null;

export async function updateAdvancedStats() {
    const movies = await fetchAllMovies();
    const watched = movies.filter(m => !m.isWatchlist);
    if (!watched.length) return;
    const ratings = watched.map(m => m.rating || 0);
    const mins = watched.reduce((sum, m) => sum + getRuntimeMinutes(m.runtime), 0);

    document.getElementById('statTotalMovies').innerText = watched.length;
    document.getElementById('statTotalHours').innerText = Math.round(mins / 60) + 'h';
    document.getElementById('statReviewsCount').innerText = watched.filter(m => m.fileData).length;
    document.getElementById('statAvgRating').innerText = (ratings.reduce((a, b) => a + b) / ratings.length).toFixed(2);
    document.getElementById('statMedian').innerText = getMedian(ratings).toFixed(1);
    document.getElementById('statStdDev').innerText = getStdDev(ratings).toFixed(2);

    const dirMap = new Map();
    watched.forEach(m => {
        if (m.director && m.director !== 'Unknown') {
            if (!dirMap.has(m.director)) dirMap.set(m.director, { count: 0, time: 0, sumRating: 0, ratedCount: 0 });
            const d = dirMap.get(m.director);
            d.count++;
            d.time += getRuntimeMinutes(m.runtime);
            if (m.rating != null && !isNaN(m.rating)) {
                d.sumRating += m.rating;
                d.ratedCount++;
            }
        }
    });

    const topDirs = Array.from(dirMap.entries())
        .filter(([_, d]) => d.ratedCount >= 5)
        .map(([name, d]) => ({ name, avg: d.sumRating / d.ratedCount, count: d.ratedCount }))
        .sort((a, b) => b.avg - a.avg)
        .slice(0, 5);

    document.getElementById('topDirectorsList').innerHTML = topDirs.length
        ? topDirs.map(d => `<div class="stat-badge">${d.name} · ⭐ ${d.avg.toFixed(1)} (${d.count} film)</div>`).join('')
        : '<p style="color: var(--text-muted); margin: 0;">Serve almeno 5 film votati per regista.</p>';

    const dirTime = Array.from(dirMap.entries()).sort((a, b) => b[1].time - a[1].time).slice(0, 5);
    document.getElementById('directorTimeList').innerHTML = dirTime.map(([n, d]) => `<div class="stat-badge">${n} · ${Math.round(d.time / 60)}h</div>`).join('');

    const genreStats = new Map();
    watched.forEach(m => {
        if (m.genres) {
            m.genres.split(', ').forEach(g => {
                if (!genreStats.has(g)) genreStats.set(g, { sum: 0, count: 0 });
                genreStats.get(g).sum += m.rating || 0;
                genreStats.get(g).count++;
            });
        }
    });
    const topGenres = Array.from(genreStats.entries())
        .map(([name, data]) => ({ name, avg: data.sum / data.count, count: data.count }))
        .filter(g => g.count >= 2)
        .sort((a, b) => b.avg - a.avg)
        .slice(0, 5);

    document.getElementById('topGenresList').innerHTML = topGenres.length
        ? topGenres.map(g => `<div class="stat-badge">${g.name} · ⭐ ${g.avg.toFixed(1)} (${g.count} film)</div>`).join('')
        : '<p style="color: var(--text-muted); margin: 0;">Add more films to see top rated genres.</p>';

    const actorMap = new Map();
    watched.forEach(m => {
        if (m.cast && Array.isArray(m.cast)) {
            m.cast.forEach(actor => {
                if (!actorMap.has(actor)) {
                    actorMap.set(actor, { count: 0, sumRating: 0, ratedCount: 0 });
                }
                const a = actorMap.get(actor);
                a.count++;
                if (m.rating != null && !isNaN(m.rating)) {
                    a.sumRating += m.rating;
                    a.ratedCount++;
                }
            });
        }
    });

    const topActors = Array.from(actorMap.entries())
        .filter(([_, data]) => data.count >= 3)
        .map(([name, data]) => ({
            name,
            avg: data.ratedCount > 0 ? data.sumRating / data.ratedCount : 0,
            count: data.count
        }))
        .sort((a, b) => (b.count - a.count) || (b.avg - a.avg))
        .slice(0, 5);

    document.getElementById('topActorsList').innerHTML = topActors.length
        ? topActors.map(a => `<div class="stat-badge">${a.name} · ⭐ ${a.avg.toFixed(1)} (${a.count} film)</div>`).join('')
        : '<p style="color: var(--text-muted); margin: 0;">Guarda e valuta almeno 3 film per attore per vederli qui.</p>';

    if (ratingChartInstance) {
        ratingChartInstance.destroy();
    }
    const labels = [];
    const counts = new Array(21).fill(0);
    for (let i = 0; i <= 10; i += 0.5) labels.push(i.toFixed(1));
    watched.forEach(m => {
        const idx = Math.round((m.rating || 0) * 2);
        if (idx >= 0 && idx < 21) counts[idx]++;
    });
    const ctx = document.getElementById('ratingChart');
    if (ctx) {
        ratingChartInstance = new Chart(ctx, {
            type: 'bar',
            data: {
                labels,
                datasets: [{
                    data: counts,
                    backgroundColor: 'rgba(196,48,43,0.7)'
                }]
            },
            options: {
                plugins: { legend: { display: false } },
                scales: {
                    y: { beginAtZero: true, grid: { color: '#2d3748' }, ticks: { color: '#fff' } },
                    x: { ticks: { color: '#fff' } }
                }
            }
        });
    }
}

export async function buildDirectorsRanking() {
    const container = document.getElementById('rankingContainer');
    container.innerHTML = '<p style="text-align:center; color:var(--text-muted);">Caricamento classifica...</p>';

    const movies = await fetchAllMovies();
    const watched = movies.filter(m => !m.isWatchlist && m.rating != null);

    const dirMap = new Map();
    watched.forEach(m => {
        if (!m.director || m.director === 'Unknown') return;
        if (!dirMap.has(m.director)) {
            dirMap.set(m.director, { films: [], sumRating: 0, ratedCount: 0 });
        }
        const d = dirMap.get(m.director);
        d.films.push(m);
        d.sumRating += m.rating;
        d.ratedCount++;
    });

    const directors = Array.from(dirMap.entries())
        .filter(([_, data]) => data.ratedCount >= 3)
        .map(([name, data]) => ({
            name,
            avg: data.sumRating / data.ratedCount,
            count: data.ratedCount,
            allFilms: data.films.sort((a, b) => b.rating - a.rating)
        }))
        .sort((a, b) => b.avg - a.avg)
        .slice(0, 25);

    container.innerHTML = '';
    let rank = 1;

    for (const dir of directors) {
        const imageUrl = await fetchDirectorImage(dir.name);
        const avatarHTML = imageUrl
            ? `<img src="${imageUrl}" alt="${dir.name}" class="director-avatar">`
            : `<div class="director-avatar" style="display:flex;align-items:center;justify-content:center;font-size:1.5rem;">🎬</div>`;

        const postersHTML = dir.allFilms.map(film =>
            `<img src="${film.poster}" alt="${film.title}" class="director-film-poster" onclick="window.openReview('${film.id}')" title="${film.title} (${film.rating})" loading="lazy">`
        ).join('');

        container.innerHTML += `
      <div class="director-card">
        <span class="rank-badge">${rank}</span>
        ${avatarHTML}
        <div class="director-info">
          <p class="director-name">${dir.name}</p>
          <p class="director-rating">⭐ ${dir.avg.toFixed(1)} (${dir.count} film)</p>
          <div class="director-posters-grid">${postersHTML}</div>
        </div>
      </div>
    `;
        rank++;
    }

    if (directors.length === 0) {
        container.innerHTML = '<p style="text-align:center;">Nessun regista con almeno 3 film visti.</p>';
    }
}

export async function buildActorsRanking() {
    const container = document.getElementById('actorsRankingContainer');
    container.innerHTML = '<p style="text-align:center; color:var(--text-muted);">Caricamento classifica...</p>';

    const movies = await fetchAllMovies();
    const watched = movies.filter(m => !m.isWatchlist && m.rating != null);

    const actorMap = new Map();
    watched.forEach(m => {
        if (m.cast && Array.isArray(m.cast)) {
            m.cast.forEach(actor => {
                if (!actorMap.has(actor)) {
                    actorMap.set(actor, { films: [], sumRating: 0, ratedCount: 0 });
                }
                const aData = actorMap.get(actor);
                aData.films.push(m);
                if (m.rating != null && !isNaN(m.rating)) {
                    aData.sumRating += m.rating;
                    aData.ratedCount++;
                }
            });
        }
    });

    const topActors = Array.from(actorMap.entries())
        .filter(([_, data]) => data.films.length >= 3)
        .map(([name, data]) => ({
            name,
            count: data.films.length,
            avg: data.ratedCount > 0 ? data.sumRating / data.ratedCount : 0,
            films: data.films.sort((a, b) => b.rating - a.rating).slice(0, 10)
        }))
        .sort((a, b) => (b.count - a.count) || (b.avg - a.avg))
        .slice(0, 25);

    container.innerHTML = '';
    let rank = 1;

    for (const actor of topActors) {
        const imageUrl = await fetchActorImage(actor.name);
        const avatarHTML = imageUrl
            ? `<img src="${imageUrl}" alt="${actor.name}" class="actor-avatar">`
            : `<div class="actor-avatar" style="display:flex;align-items:center;justify-content:center;font-size:1.5rem;">🎭</div>`;

        const postersHTML = actor.films.map(film =>
            `<img src="${film.poster}" alt="${film.title}" class="actor-film-poster" onclick="window.openReview('${film.id}')" title="${film.title} (${film.rating})" loading="lazy">`
        ).join('');

        container.innerHTML += `
            <div class="actor-card">
                <span class="actor-rank-badge">${rank}</span>
                ${avatarHTML}
                <div class="actor-info">
                    <p class="actor-name">${actor.name}</p>
                    <p class="actor-stats">⭐ ${actor.avg.toFixed(1)} (${actor.count} film)</p>
                    <div class="actor-posters-grid">${postersHTML}</div>
                </div>
            </div>
        `;
        rank++;
    }

    if (topActors.length === 0) {
        container.innerHTML = '<p style="text-align:center;">Nessun attore con almeno 3 film visti.</p>';
    }
}

export async function buildGenreChart() {
    const container = document.getElementById('genreChartList');
    container.innerHTML = '<p style="text-align:center; color:var(--text-muted);">Calcolo statistiche…</p>';

    const movies = await fetchAllMovies();
    const watched = movies.filter(m => !m.isWatchlist && m.rating != null);

    const genreMap = new Map();
    watched.forEach(m => {
        const genres = (m.genres || '').split(', ');
        genres.forEach(g => {
            if (!g) return;
            if (!genreMap.has(g)) genreMap.set(g, { sum: 0, count: 0 });
            const data = genreMap.get(g);
            data.sum += m.rating;
            data.count++;
        });
    });

    const genreList = Array.from(genreMap.entries())
        .map(([name, data]) => ({ name, avg: data.sum / data.count, count: data.count }))
        .filter(g => g.count >= 2)
        .sort((a, b) => b.avg - a.avg);

    const canvas = document.getElementById('genreRatingChart');
    if (genreChartInstance) genreChartInstance.destroy();

    genreChartInstance = new Chart(canvas, {
        type: 'bar',
        data: {
            labels: genreList.map(g => g.name),
            datasets: [{
                label: 'Media voto',
                data: genreList.map(g => g.avg.toFixed(1)),
                backgroundColor: 'rgba(196,48,43,0.7)',
                borderColor: '#c4302b',
                borderWidth: 1
            }]
        },
        options: {
            indexAxis: 'y',
            responsive: true,
            plugins: { legend: { display: false } },
            scales: {
                x: { beginAtZero: true, max: 10, grid: { color: '#2d3748' }, ticks: { color: '#fff' } },
                y: { ticks: { color: '#fff' } }
            }
        }
    });

    container.innerHTML = genreList.map(g => `
    <div class="genre-list-item">
      <span class="genre-name">${g.name}</span>
      <span class="genre-stats">⭐ ${g.avg.toFixed(1)} (${g.count} film)</span>
    </div>
  `).join('');

    if (genreList.length === 0) {
        container.innerHTML = '<p style="text-align:center;">Aggiungi almeno 2 film per genere per vedere le statistiche.</p>';
    }
}
