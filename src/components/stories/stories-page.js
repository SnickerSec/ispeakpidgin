// Stories page - load, display, and filter stories
var storiesData = { stories: [] };

function createSlug(text) {
    return text.toLowerCase()
        .replace(/['ʻ`‘’]/g, '')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
}

// Helper function to escape HTML entities to prevent XSS
function escapeHtml(text) {
    if (!text) return '';
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

var STORIES_PER_PAGE = 6;
var AUDIO_BASE = 'https://jfzgzjgdptowfbtljvyp.supabase.co/storage/v1/object/public/audio-assets/';

function storyExcerpt(text) {
    text = String(text || '');
    return text.length <= 180 ? text : text.slice(0, 180).replace(/\s+\S*$/, '') + '…';
}

function renderStoryCard(story, index) {
    var url = '/story/' + createSlug(story.title) + '.html';
    var tags = story.tags.slice(0, 3).map(function(tag) {
        return '<span>' + escapeHtml(String(tag).replace(/_/g, ' ')) + '</span>';
    }).join('');
    // Every card stays in the page (later ones hidden) so all stories keep their links
    return '<li class="story-card"' + (index >= STORIES_PER_PAGE ? ' hidden' : '') + '>' +
        '<h2><a href="' + url + '">' + escapeHtml(story.title) + '</a></h2>' +
        '<p class="story-meta"><strong class="difficulty-' + escapeHtml(story.difficulty) + '">' + escapeHtml(story.difficulty) + '</strong>' + tags + '</p>' +
        '<p class="story-excerpt">' + escapeHtml(storyExcerpt(story.pidginText)) + '</p>' +
        '<div class="story-actions">' +
            '<a class="story-read" href="' + url + '" aria-label="Read ' + escapeHtml(story.title) + '">Read story</a>' +
            (story.audioExample ? '<button type="button" class="play-story-btn" data-audio="' + escapeHtml(story.audioExample) + '" data-title="' + escapeHtml(story.title) + '"></button>' : '') +
        '</div>' +
    '</li>';
}

function displayStories(filter) {
    filter = filter || 'all';
    var container = document.getElementById('stories-container');
    var noResults = document.getElementById('no-results');
    var isLevel = filter === 'beginner' || filter === 'intermediate' || filter === 'advanced';

    var stories = (storiesData.stories || []).filter(function(story) {
        if (filter === 'all') return true;
        return isLevel ? story.difficulty === filter : (story.tags || []).includes(filter);
    });

    stopStory();
    noResults.classList.toggle('hidden', stories.length > 0);
    container.innerHTML = stories.map(renderStoryCard).join('');
    container.querySelectorAll('.play-story-btn').forEach(function(btn) {
        setPlayButton(btn, 'idle');
        btn.addEventListener('click', function() { toggleStory(btn); });
    });
    updateShowMore();
}

function updateShowMore() {
    var hiddenCount = document.querySelectorAll('#stories-container .story-card[hidden]').length;
    var btn = document.getElementById('show-more-stories');
    btn.classList.toggle('hidden', hiddenCount === 0);
    btn.textContent = 'Show ' + Math.min(hiddenCount, STORIES_PER_PAGE) + ' more ' + (hiddenCount === 1 ? 'story' : 'stories');
}

function showMoreStories() {
    var next = Array.from(document.querySelectorAll('#stories-container .story-card[hidden]')).slice(0, STORIES_PER_PAGE);
    next.forEach(function(card) { card.hidden = false; });
    updateShowMore();
    if (next[0]) next[0].querySelector('a').focus({ preventScroll: true });
}

// One recording at a time, streamed straight from storage
var storyAudio = null;
var storyAudioBtn = null;

function setPlayButton(btn, state) {
    var look = {
        idle: ['lucide:play', 'Listen'],
        loading: ['lucide:loader-2', 'Loading'],
        playing: ['lucide:square', 'Stop'],
        error: ['lucide:rotate-cw', 'Try again']
    }[state];
    btn.innerHTML = '<iconify-icon icon="' + look[0] + '"></iconify-icon> ' + look[1];
    btn.setAttribute('aria-label', look[1] + ': ' + btn.dataset.title);
}

function stopStory(state) {
    if (!storyAudio) return;
    storyAudio.pause();
    setPlayButton(storyAudioBtn, state || 'idle');
    storyAudio = null;
    storyAudioBtn = null;
}

function toggleStory(btn) {
    var wasThisOne = storyAudioBtn === btn;
    stopStory();
    if (wasThisOne) return;

    var audio = new Audio(AUDIO_BASE + encodeURIComponent(btn.dataset.audio));
    storyAudio = audio;
    storyAudioBtn = btn;
    setPlayButton(btn, 'loading');
    audio.addEventListener('playing', function() { if (storyAudio === audio) setPlayButton(btn, 'playing'); });
    audio.addEventListener('ended', function() { if (storyAudio === audio) stopStory(); });
    audio.play().catch(function(error) {
        if (storyAudio !== audio) return; // stopped before it started
        console.error('Story audio failed:', error);
        stopStory('error');
    });
}

document.getElementById('show-more-stories').addEventListener('click', showMoreStories);

// Filter functionality
document.querySelectorAll('.filter-btn').forEach(function(btn) {
    btn.addEventListener('click', function() {
        document.querySelectorAll('.filter-btn').forEach(function(b) { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false'); });
        this.classList.add('active');
        this.setAttribute('aria-pressed', 'true');
        displayStories(this.getAttribute('data-filter'));
    });
});

// Initial load
async function initStories() {
    try {
        if (window.supabaseAPI) {
            storiesData = await window.supabaseAPI.loadStories();
        } else {
            throw new Error('Supabase API loader not available');
        }
    } catch (error) {
        console.error('Stories failed to load:', error);
    }
    if (!storiesData.stories || storiesData.stories.length === 0) {
        document.getElementById('stories-container').innerHTML =
            '<li class="stories-error"><p>The stories could not load. Check your connection and try again.</p>' +
            '<button type="button" class="hp-btn" onclick="location.reload()">Try again</button></li>';
        return;
    }
    displayStories();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initStories);
} else {
    initStories();
}
