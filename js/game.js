// ============================================================
//  2048-STYLE WORD GAME
//  Words are loaded from Firestore via firebase-auth.js.
//  If Firestore is unreachable within 3 seconds, the game shows an error.
// ============================================================

const todayDateString        = new Date().toISOString().split('T')[0];
const STORAGE_KEY_SEEN       = 'zborci_howtoplay_seen';
const STORAGE_KEY_RESULT     = 'zborci_result_' + todayDateString;
const STORAGE_KEY_STATE      = 'zborci_state_'  + todayDateString;

let dailyWord        = '';
let dailyDefinition  = '';
let wordStages       = []; // ['М', 'МА', 'МАК', ...] — one stage per merge level

// Build the progressive letter stages for the daily word (e.g. М → МА → МАК)
function buildWordStages() {
  wordStages = [];
  for (let i = 1; i <= dailyWord.length; i++) {
    wordStages.push(dailyWord.slice(0, i));
  }
}


// ============================================================
//  GAME STATE
// ============================================================

let tiles              = [];
let tileElements       = {};  // tileId -> DOM element
let nextTileId         = 0;
let score              = 0;
let highestTileLevel   = 0;   // highest tile level reached this session
let gameWon            = false;
let animationInProgress = false;
let gameFinished       = false;
let totalMoveCount     = 0;


// ============================================================
//  HOW TO PLAY
// ============================================================

// Mark instructions as seen and close the modal;
// show login prompt for guests right after
function dismissHowToPlay() {
  localStorage.setItem(STORAGE_KEY_SEEN, '1');
  closeModal('howToPlayModal');

  const userIsGuest = !localStorage.getItem('zborci_user');
  if (userIsGuest) {
    setTimeout(() => openModal('loginModal'), 400);
  }
}


// ============================================================
//  STATS POPUP
// ============================================================

let statsCountdownTimer = null;

// Toggle the stats popup open/closed and start or stop the countdown
function toggleStatsPopup() {
  const statsPopup   = document.getElementById('stats-popup');
  const popupIsOpen  = statsPopup.classList.toggle('open');

  if (popupIsOpen) {
    refreshStatsPopup();
    statsCountdownTimer = setInterval(updateNextWordCountdown, 1000);
  } else {
    clearInterval(statsCountdownTimer);
  }
}

// Fill the stats popup with the current score, unlocked letters, and today's result
function refreshStatsPopup() {
  document.getElementById('sp-score').textContent = score;

  const unlockedLettersContainer = document.getElementById('sp-unlocked');
  unlockedLettersContainer.innerHTML = '';
  for (let i = 0; i < Math.min(highestTileLevel, dailyWord.length); i++) {
    const letterChip       = document.createElement('span');
    letterChip.className   = 'ul-chip';
    letterChip.textContent = dailyWord[i];
    unlockedLettersContainer.appendChild(letterChip);
  }

  const savedTodayResult   = JSON.parse(localStorage.getItem(STORAGE_KEY_RESULT) || 'null');
  const historyWrapSection = document.getElementById('sp-history-wrap');
  const historyListEl      = document.getElementById('sp-history');

  if (savedTodayResult) {
    const playerWon = savedTodayResult.result === 'win';
    historyWrapSection.style.display = 'block';
    historyListEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;
                  padding:6px 8px;border-radius:8px;background:${playerWon ? '#f0fdf4' : '#fff8f0'};">
        <span style="font-size:13px;display:inline-flex;align-items:center;gap:6px;">
          <i data-lucide="${playerWon ? 'trophy' : 'puzzle'}"
             style="width:14px;height:14px;color:${playerWon ? '#16a34a' : '#ea580c'};"></i>Денес
        </span>
        <span style="font-family:'Manrope',sans-serif;font-weight:700;font-size:13px;
                     color:${playerWon ? '#16a34a' : '#ea580c'};">${savedTodayResult.score} pts · ${savedTodayResult.ts}</span>
      </div>`;
    lucide.createIcons();
  } else {
    historyWrapSection.style.display = 'none';
  }

  updateNextWordCountdown();
}

// Show how long until the next word is available (counts down to midnight)
function updateNextWordCountdown() {
  const rightNow          = new Date();
  const nextMidnight      = new Date(rightNow);
  nextMidnight.setHours(24, 0, 0, 0);
  const millisecondsLeft  = nextMidnight - rightNow;

  const hoursLeft   = String(Math.floor(millisecondsLeft / 3600000)).padStart(2, '0');
  const minutesLeft = String(Math.floor((millisecondsLeft % 3600000) / 60000)).padStart(2, '0');
  const secondsLeft = String(Math.floor((millisecondsLeft % 60000) / 1000)).padStart(2, '0');

  const countdownDisplay = document.getElementById('sp-countdown');
  if (countdownDisplay) countdownDisplay.textContent = hoursLeft + ':' + minutesLeft + ':' + secondsLeft;
}

// Close the stats popup when the user clicks outside of it
document.addEventListener('click', clickEvent => {
  const statsPopup      = document.getElementById('stats-popup');
  const statsOpenButton = document.getElementById('stats-fab');
  const clickedOutsidePopup  = !statsPopup.contains(clickEvent.target);
  const clickedNotOnButton   = clickEvent.target !== statsOpenButton;

  if (statsPopup.classList.contains('open') && clickedOutsidePopup && clickedNotOnButton) {
    statsPopup.classList.remove('open');
    clearInterval(statsCountdownTimer);
  }
});


// ============================================================
//  BOARD SETUP
// ============================================================

// Create the 4×4 background grid cells
function initBoard() {
  const boardBackground = document.getElementById('board-bg');
  boardBackground.innerHTML = '';
  for (let i = 0; i < 16; i++) {
    const backgroundCell = document.createElement('div');
    backgroundCell.className = 'board-bg-cell';
    boardBackground.appendChild(backgroundCell);
  }
}


// ============================================================
//  TILE POSITIONING
// ============================================================

// Calculate the pixel position and size of a tile at a given grid row/col.
// renderTiles() guards against calling this when clientWidth = 0, so boardWidth
// is always a real positive number here.
function getTilePixelPosition(row, col) {
  const boardWidth   = document.getElementById('board-container').clientWidth;
  const boardPadding = 12;
  const tileGap      = 10;
  const tileSize     = (boardWidth - boardPadding * 2 - tileGap * 3) / 4;
  return {
    left : boardPadding + col * (tileSize + tileGap),
    top  : boardPadding + row * (tileSize + tileGap),
    size : tileSize,
  };
}

// Return the CSS class for a tile based on its current level
function getTileColorClass(tileLevel) {
  return tileLevel >= wordStages.length ? 'win-tile' : 'lv' + tileLevel;
}


// ============================================================
//  RENDER TILES
// ============================================================

function renderTiles(shouldAnimateNewTiles = true) {
  // If the board hasn't been laid out yet (clientWidth = 0), skip this render.
  // The ResizeObserver will call renderTiles(false) the moment the board gets
  // its real size, so tiles will appear correctly without any overflow glitch.
  const boardEl = document.getElementById('board-container');
  if (!boardEl || boardEl.clientWidth <= 0) return;

  const tileLayer = document.getElementById('tile-layer');

  // Remove DOM elements for tiles that no longer exist in state
  Object.keys(tileElements).forEach(tileId => {
    const tileStillExists = tiles.find(tile => tile.id == tileId);
    if (!tileStillExists) {
      tileElements[tileId].remove();
      delete tileElements[tileId];
    }
  });

  tiles.forEach(tile => {
    const pixelPosition  = getTilePixelPosition(tile.row, tile.col);
    let   tileElement    = tileElements[tile.id];
    const tileIsNew      = !tileElement;

    if (tileIsNew) {
      tileElement = document.createElement('div');
      tileLayer.appendChild(tileElement);
      tileElements[tile.id] = tileElement;

      // Place without transition first to avoid flicker on creation
      tileElement.style.transition = 'none';
      tileElement.style.left   = pixelPosition.left + 'px';
      tileElement.style.top    = pixelPosition.top  + 'px';
      tileElement.style.width  = pixelPosition.size + 'px';
      tileElement.style.height = pixelPosition.size + 'px';
      void tileElement.offsetWidth; // force reflow so transition re-enables cleanly
      tileElement.style.transition = '';
    } else {
      tileElement.style.left   = pixelPosition.left + 'px';
      tileElement.style.top    = pixelPosition.top  + 'px';
      tileElement.style.width  = pixelPosition.size + 'px';
      tileElement.style.height = pixelPosition.size + 'px';
    }

    tileElement.className = 'tile-2048 ' + getTileColorClass(tile.value);
    if (tile.dying)                         tileElement.classList.add('tile-dying');
    if (tileIsNew && shouldAnimateNewTiles) tileElement.classList.add('tile-new');

    if (tile.justMerged) {
      tileElement.classList.add('tile-pop');
      tileElement.addEventListener('animationend', () => tileElement.classList.remove('tile-pop'), { once: true });
      tile.justMerged = false;
    }

    tileElement.textContent = wordStages[Math.min(tile.value, wordStages.length) - 1];
  });

  animateScoreTo(score);

  const statsPopupIsOpen = document.getElementById('stats-popup').classList.contains('open');
  if (statsPopupIsOpen) refreshStatsPopup();
}


// ============================================================
//  ADD RANDOM TILE
// ============================================================

// Spawn a new level-1 tile on a random empty cell
function spawnRandomTile() {
  const occupiedCells  = new Set(tiles.map(tile => tile.row * 4 + tile.col));
  const emptyCells     = [];
  for (let i = 0; i < 16; i++) {
    if (!occupiedCells.has(i)) emptyCells.push(i);
  }
  if (!emptyCells.length) return;

  const randomCellIndex = emptyCells[Math.floor(Math.random() * emptyCells.length)];
  tiles.push({
    id    : nextTileId++,
    value : 1,
    row   : Math.floor(randomCellIndex / 4),
    col   : randomCellIndex % 4,
  });
}


// ============================================================
//  UNLOCKED LETTERS
// ============================================================

let previousUnlockedCount = 0;

// Update the unlocked letter chips and progress bar based on the highest tile level
function renderUnlockedLetters() {
  const highestCurrentLevel = tiles.length ? Math.max(...tiles.map(tile => tile.value)) : 0;
  const newLetterUnlocked   = highestCurrentLevel > highestTileLevel;
  if (newLetterUnlocked) highestTileLevel = highestCurrentLevel;

  const chipsContainer    = document.getElementById('unlocked-chips');
  const totalLetterCount  = dailyWord.length;
  const unlockedCount     = Math.min(highestTileLevel, totalLetterCount);

  chipsContainer.innerHTML = '';
  for (let i = 0; i < unlockedCount; i++) {
    const letterChip       = document.createElement('span');
    letterChip.className   = 'ul-chip';
    letterChip.textContent = dailyWord[i];
    const isNewestUnlock   = newLetterUnlocked && i === unlockedCount - 1;
    if (isNewestUnlock) letterChip.classList.add('just-unlocked');
    chipsContainer.appendChild(letterChip);
  }

  const progressBarFill    = document.getElementById('progress-fill');
  const progressCountLabel = document.getElementById('progress-count');
  const progressTotalLabel = document.getElementById('progress-total');
  if (progressBarFill)    progressBarFill.style.width      = totalLetterCount ? ((unlockedCount / totalLetterCount) * 100) + '%' : '0%';
  if (progressCountLabel) progressCountLabel.textContent   = unlockedCount;
  if (progressTotalLabel) progressTotalLabel.textContent   = totalLetterCount;

  const newLettersUnlockedSinceLastRender = unlockedCount > previousUnlockedCount;
  if (newLettersUnlockedSinceLastRender) flashBoard();

  renderWordSlots();
  previousUnlockedCount = unlockedCount;
}


// ============================================================
//  VISUAL EFFECTS
// ============================================================

// Flash the board with a brief highlight when a new letter is unlocked
function flashBoard() {
  const boardContainer = document.getElementById('board-container');
  if (!boardContainer) return;
  boardContainer.classList.remove('flash');
  void boardContainer.offsetWidth;
  boardContainer.classList.add('flash');
}

// Briefly bump the score display to draw attention to a point gain
function animateScoreBump() {
  const scoreDisplay = document.getElementById('score-2048');
  if (!scoreDisplay) return;
  scoreDisplay.classList.remove('bumped');
  void scoreDisplay.offsetWidth;
  scoreDisplay.classList.add('bumped');
}

// Show a floating "+N" popup above the merged tile
function showPointsPopup(pointsGained, tileRow, tileCol) {
  const boardContainer = document.getElementById('board-container');
  if (!boardContainer) return;

  const cellWidth  = boardContainer.getBoundingClientRect().width / 4;
  const floatingEl = document.createElement('div');
  floatingEl.className   = 'float-pts';
  floatingEl.textContent = '+' + pointsGained;
  floatingEl.style.left  = (tileCol * cellWidth + cellWidth / 2 - 12) + 'px';
  floatingEl.style.top   = (tileRow * cellWidth + cellWidth / 2 - 10) + 'px';
  boardContainer.appendChild(floatingEl);
  setTimeout(() => floatingEl.remove(), 900);
}

// Show an expanding ripple circle at the position of a merge
function showMergeRipple(tileRow, tileCol) {
  const boardContainer = document.getElementById('board-container');
  if (!boardContainer) return;

  const pixelPosition  = getTilePixelPosition(tileRow, tileCol);
  const rippleEl       = document.createElement('div');
  rippleEl.className    = 'merge-ripple';
  rippleEl.style.left   = pixelPosition.left + 'px';
  rippleEl.style.top    = pixelPosition.top  + 'px';
  rippleEl.style.width  = pixelPosition.size + 'px';
  rippleEl.style.height = pixelPosition.size + 'px';
  boardContainer.appendChild(rippleEl);
  setTimeout(() => rippleEl.remove(), 720);
}

// Update the individual letter slots under the board to show unlocked letters
function renderWordSlots() {
  const wordSlotsContainer = document.getElementById('word-slots');
  if (!wordSlotsContainer) return;

  const unlockedCount = Math.min(highestTileLevel, dailyWord.length);

  // Rebuild slots only if the word length changed (avoids unnecessary DOM thrash)
  const slotCountChanged = wordSlotsContainer.childElementCount !== dailyWord.length;
  if (slotCountChanged) {
    wordSlotsContainer.innerHTML = '';
    for (let i = 0; i < dailyWord.length; i++) {
      const slot       = document.createElement('div');
      slot.className   = 'word-slot';
      wordSlotsContainer.appendChild(slot);
    }
  }

  [...wordSlotsContainer.children].forEach((slot, i) => {
    if (i < unlockedCount) {
      slot.textContent = dailyWord[i];
      if (!slot.classList.contains('filled')) {
        slot.classList.remove('filled');
        void slot.offsetWidth;
        slot.classList.add('filled');
      }
    } else {
      slot.classList.remove('filled');
      slot.textContent = '';
    }
  });
}


// ============================================================
//  COMBO INDICATOR
// ============================================================

let currentComboCount  = 0;
let comboHideTimer     = null;

// Show the combo HUD when multiple merges happen in a single move
function updateComboDisplay(mergeCountThisTurn) {
  const comboHud        = document.getElementById('combo-hud');
  const comboCountLabel = document.getElementById('combo-count');
  const notEnoughMerges = mergeCountThisTurn < 2;
  if (!comboHud || !comboCountLabel || notEnoughMerges) return;

  currentComboCount          = mergeCountThisTurn;
  comboCountLabel.textContent = currentComboCount;
  comboHud.classList.add('show');
  comboHud.classList.remove('bumped');
  void comboHud.offsetWidth;
  comboHud.classList.add('bumped');
  clearTimeout(comboHideTimer);
  comboHideTimer = setTimeout(() => comboHud.classList.remove('show'), 1800);
}


// ============================================================
//  SCORE ANIMATION
// ============================================================

let currentDisplayedScore  = 0;
let scoreAnimationTimer    = null;

// Smoothly count the score display up (or down) to a target value
function animateScoreTo(targetScore) {
  const scoreDisplay = document.getElementById('score-2048');
  if (!scoreDisplay) return;

  clearInterval(scoreAnimationTimer);
  const scoreDifference = targetScore - currentDisplayedScore;
  if (scoreDifference === 0) { scoreDisplay.textContent = targetScore; return; }

  const totalSteps    = Math.min(18, Math.max(6, Math.abs(scoreDifference)));
  const stepIncrement = scoreDifference / totalSteps;
  let currentStep     = 0;

  scoreAnimationTimer = setInterval(() => {
    currentStep++;
    currentDisplayedScore = (currentStep >= totalSteps)
      ? targetScore
      : Math.round(currentDisplayedScore + stepIncrement);
    scoreDisplay.textContent = currentDisplayedScore;
    if (currentStep >= totalSteps) clearInterval(scoreAnimationTimer);
  }, 28);
}


// ============================================================
//  CHECK IF BOARD IS STUCK
// ============================================================

// Returns true if the board is full and no adjacent tiles can merge
function isBoardStuck() {
  const boardIsFull = tiles.length >= 16;
  if (!boardIsFull) return false;

  for (const tile of tiles) {
    const rightNeighbor    = tiles.find(n => n.row === tile.row && n.col === tile.col + 1 && n.value === tile.value);
    const bottomNeighbor   = tiles.find(n => n.row === tile.row + 1 && n.col === tile.col && n.value === tile.value);
    const canMergeRight    = tile.col < 3 && rightNeighbor;
    const canMergeDown     = tile.row < 3 && bottomNeighbor;
    if (canMergeRight || canMergeDown) return false;
  }
  return true;
}


// ============================================================
//  MOVE
// ============================================================

function move(direction) {
  if (gameWon || animationInProgress || gameFinished) return;

  const boardGrid = Array.from({ length: 4 }, () => Array(4).fill(null));
  tiles.forEach(tile => boardGrid[tile.row][tile.col] = tile);

  const directionDeltas  = { left: [0, -1], right: [0, 1], up: [-1, 0], down: [1, 0] };
  const [rowDelta, colDelta] = directionDeltas[direction];
  const rowOrder = direction === 'down'  ? [3, 2, 1, 0] : [0, 1, 2, 3];
  const colOrder = direction === 'right' ? [3, 2, 1, 0] : [0, 1, 2, 3];

  let anyTileMoved      = false;
  let mergeCountThisTurn = 0;
  totalMoveCount++;

  rowOrder.forEach(row => {
    colOrder.forEach(col => {
      const currentTile = boardGrid[row][col];
      if (!currentTile || currentTile.dying) return;

      let newRow = row, newCol = col;

      while (true) {
        const targetRow      = newRow + rowDelta;
        const targetCol      = newCol + colDelta;
        const outOfBounds    = targetRow < 0 || targetRow > 3 || targetCol < 0 || targetCol > 3;
        if (outOfBounds) break;

        const neighborTile = boardGrid[targetRow][targetCol];
        if (neighborTile) {
          const canMergeWithNeighbor = neighborTile.value === currentTile.value && !neighborTile.mergedThisTurn;
          if (canMergeWithNeighbor) {
            neighborTile.value++;
            neighborTile.mergedThisTurn = true;
            neighborTile.justMerged     = true;
            score += neighborTile.value;
            showPointsPopup(neighborTile.value, targetRow, targetCol);
            showMergeRipple(targetRow, targetCol);
            animateScoreBump();
            mergeCountThisTurn++;

            const playerReachedFinalStage = neighborTile.value >= wordStages.length;
            if (playerReachedFinalStage) gameWon = true;

            currentTile.row   = targetRow;
            currentTile.col   = targetCol;
            currentTile.dying = true;
            boardGrid[row][col] = null;
            anyTileMoved = true;
          }
          break;
        }

        newRow = targetRow;
        newCol = targetCol;
      }

      const tileSlidToNewPosition = !currentTile.dying && (newRow !== row || newCol !== col);
      if (tileSlidToNewPosition) {
        boardGrid[newRow][newCol] = currentTile;
        boardGrid[row][col]       = null;
        currentTile.row = newRow;
        currentTile.col = newCol;
        anyTileMoved = true;
      }
    });
  });

  tiles.forEach(tile => delete tile.mergedThisTurn);
  if (!anyTileMoved) return;

  updateComboDisplay(mergeCountThisTurn);

  animationInProgress = true;
  renderTiles(false); // slide tiles into position, no pop animation yet

  setTimeout(() => {
    // Remove dying tiles from state and DOM
    tiles = tiles.filter(tile => !tile.dying);
    Object.keys(tileElements).forEach(tileId => {
      const tileStillExists = tiles.find(tile => tile.id == tileId);
      if (!tileStillExists) {
        tileElements[tileId].remove();
        delete tileElements[tileId];
      }
    });

    renderUnlockedLetters();

    if (gameWon) {
      renderTiles(false);
      animationInProgress = false;
      setTimeout(onGameWon, 200);
      return;
    }

    spawnRandomTile();
    renderTiles(true); // new tile pops in with animation
    animationInProgress = false;
    saveGameState();

    const boardIsNowStuck = isBoardStuck();
    if (boardIsNowStuck) setTimeout(onGameOver, 400);
  }, 150);
}


// ============================================================
//  BUILD WORD LETTER CHIPS
// ============================================================

// Render individual letter chips for the daily word into a container
function renderWordLetterChips(containerId) {
  const chipsContainer = document.getElementById(containerId);
  chipsContainer.innerHTML = '';

  const letterCount  = dailyWord.length;
  const chipWidth    = Math.max(14, Math.floor((360 - (letterCount - 1) * 4) / letterCount));
  const chipFontSize = Math.max(10, Math.min(22, Math.floor(chipWidth * 0.55)));

  for (const letter of dailyWord) {
    const letterChip          = document.createElement('span');
    letterChip.className      = 'letter-chip';
    letterChip.textContent    = letter;
    letterChip.style.fontSize = chipFontSize + 'px';
    chipsContainer.appendChild(letterChip);
  }
}


// ============================================================
//  SAVE DAILY RESULT
// ============================================================

// Persist the final win/lose result to localStorage and clear the in-progress snapshot
function saveDailyResult(gameOutcome, finalScore) {
  const currentTime = new Date().toLocaleTimeString('mk', { hour: '2-digit', minute: '2-digit' });
  localStorage.setItem(STORAGE_KEY_RESULT, JSON.stringify({
    result       : gameOutcome,
    score        : finalScore,
    moves        : totalMoveCount,
    highestLevel : highestTileLevel,
    ts           : currentTime,
  }));
  // Game is over — no need to keep the in-progress snapshot
  localStorage.removeItem(STORAGE_KEY_STATE);
}


// ============================================================
//  SAVE / RESTORE IN-PROGRESS STATE
// ============================================================

// Snapshot the current game state to localStorage so it survives a page refresh
function saveGameState() {
  if (gameFinished) return;
  localStorage.setItem(STORAGE_KEY_STATE, JSON.stringify({
    tiles        : tiles.map(t => ({ id: t.id, value: t.value, row: t.row, col: t.col })),
    score,
    highestLevel : highestTileLevel,
    nextTileId,
    totalMoves   : totalMoveCount,
  }));
}

// Restore a previously saved in-progress game; returns true if state was found
function loadGameState() {
  const savedState = JSON.parse(localStorage.getItem(STORAGE_KEY_STATE) || 'null');
  const savedStateIsValid = savedState && Array.isArray(savedState.tiles) && savedState.tiles.length;
  if (!savedStateIsValid) return false;

  tiles                 = savedState.tiles;
  score                 = savedState.score        || 0;
  highestTileLevel      = savedState.highestLevel || 0;
  nextTileId            = savedState.nextTileId   || savedState.tiles.length;
  totalMoveCount        = savedState.totalMoves   || 0;
  previousUnlockedCount = highestTileLevel;
  currentDisplayedScore = score;
  return true;
}


// ============================================================
//  WIN
// ============================================================

function onGameWon() {
  gameFinished = true;
  saveDailyResult('win', score);
  window.firebaseSaveGameResult?.('win', score, dailyWord, totalMoveCount).catch(console.error);

  lockBoard();
  renderWordLetterChips('win-word-chips');
  document.getElementById('win-def').textContent   = dailyDefinition;
  document.getElementById('win-score').textContent = score;
  updateShareLinks(true);
  startCountdown('win-countdown');
  spawnConfetti();
  openModal('winModal');
}

// Spawn animated confetti pieces in the win modal
function spawnConfetti() {
  const confettiLayer = document.getElementById('winConfetti');
  if (!confettiLayer) return;

  confettiLayer.innerHTML = '';
  const confettiColors = ['#f76100', '#3e1630', '#22c55e', '#fa8533', '#ffd166', '#ef476f'];

  for (let i = 0; i < 45; i++) {
    const confettiPiece = document.createElement('div');
    confettiPiece.className = 'confetti-piece';
    confettiPiece.style.left             = (Math.random() * 100) + '%';
    confettiPiece.style.background       = confettiColors[Math.floor(Math.random() * confettiColors.length)];
    confettiPiece.style.setProperty('--dx', (Math.random() * 160 - 80).toFixed(1) + 'px');
    confettiPiece.style.animationDelay    = (Math.random() * 0.4).toFixed(2)       + 's';
    confettiPiece.style.animationDuration = (1.6 + Math.random() * 1.2).toFixed(2) + 's';
    const pieceSize = (6 + Math.random() * 6).toFixed(1) + 'px';
    confettiPiece.style.width     = pieceSize;
    confettiPiece.style.height    = pieceSize;
    confettiPiece.style.transform = `rotate(${Math.floor(Math.random() * 360)}deg)`;
    confettiLayer.appendChild(confettiPiece);
  }

  setTimeout(() => { if (confettiLayer) confettiLayer.innerHTML = ''; }, 3500);
}


// ============================================================
//  GAME OVER
// ============================================================

function onGameOver() {
  gameFinished = true;
  saveDailyResult('lose', score);
  window.firebaseSaveGameResult?.('lose', score, dailyWord, totalMoveCount).catch(console.error);

  lockBoard();
  renderWordLetterChips('go-word-chips');
  document.getElementById('go-def').textContent = dailyDefinition;
  updateShareLinks(false);
  startCountdown('go-countdown');
  openModal('gameOverModal');
}


// ============================================================
//  LOCK BOARD AFTER GAME ENDS
// ============================================================

// Show the transparent overlay that blocks further input on the board
function lockBoard() {
  const boardLockOverlay = document.getElementById('board-lock');
  if (boardLockOverlay) boardLockOverlay.style.display = 'flex';
}


// ============================================================
//  SHARE
// ============================================================

const GAME_SHARE_URL = 'https://zborci.netlify.app/pages/game.html';

// Format today's date as DD.MM.YYYY for the share text
function formatShareDate() {
  const [year, month, day] = todayDateString.split('-');
  return `${day}.${month}.${year}`;
}

// Build the share message with a progress bar emoji, score, and move count
function buildShareText(playerWon) {
  const totalLetterCount    = dailyWord.length;
  const unlockedLetterCount = Math.min(highestTileLevel, totalLetterCount);
  const emojiProgressBar    = '🟧'.repeat(unlockedLetterCount) + '⬜'.repeat(totalLetterCount - unlockedLetterCount);

  const shareHeader = playerWon
    ? `Зборци ${formatShareDate()} — ${totalLetterCount}/${totalLetterCount} ✓`
    : `Зборци ${formatShareDate()} — ${unlockedLetterCount}/${totalLetterCount}`;

  const scoreAndMovesLine = `${score} поени во ${totalMoveCount} потези`;
  return `${shareHeader}\n${emojiProgressBar}\n${scoreAndMovesLine}\n${GAME_SHARE_URL}`;
}

// Update all share buttons in the win/game-over modal with the correct links and text
function updateShareLinks(playerWon) {
  const shareText        = buildShareText(playerWon);
  const encodedShareText = encodeURIComponent(shareText);
  const encodedShareUrl  = encodeURIComponent(GAME_SHARE_URL);
  const modalIdPrefix    = playerWon ? '' : 'go-';
  const sharePreviewId   = playerWon ? 'win-share-preview' : 'go-share-preview';

  const sharePreviewEl = document.getElementById(sharePreviewId);
  if (sharePreviewEl) sharePreviewEl.textContent = shareText;

  // Populate the result stat values shown in the modal
  if (playerWon) {
    const winMovesLabel = document.getElementById('win-stat-moves');
    if (winMovesLabel) winMovesLabel.textContent = totalMoveCount;
  } else {
    const totalLetterCount    = dailyWord.length;
    const unlockedLetterCount = Math.min(highestTileLevel, totalLetterCount);
    const loseLettersLabel    = document.getElementById('go-stat-letters');
    const loseScoreLabel      = document.getElementById('go-stat-score');
    const loseMovesLabel      = document.getElementById('go-stat-moves');
    if (loseLettersLabel) loseLettersLabel.textContent = `${unlockedLetterCount}/${totalLetterCount}`;
    if (loseScoreLabel)   loseScoreLabel.textContent   = score;
    if (loseMovesLabel)   loseMovesLabel.textContent   = totalMoveCount;
  }

  const facebookShareLink  = document.getElementById(modalIdPrefix + 'fb-share-link');
  const twitterShareLink   = document.getElementById(modalIdPrefix + 'x-share-link');
  const whatsappShareLink  = document.getElementById(modalIdPrefix + 'wa-share-link');
  const nativeShareButton  = document.getElementById(modalIdPrefix + 'native-share-btn');

  if (facebookShareLink) facebookShareLink.href = `https://www.facebook.com/sharer/sharer.php?u=${encodedShareUrl}&quote=${encodedShareText}`;
  if (twitterShareLink)  twitterShareLink.href  = `https://twitter.com/intent/tweet?text=${encodedShareText}&url=${encodedShareUrl}`;
  if (whatsappShareLink) whatsappShareLink.href  = `https://wa.me/?text=${encodedShareText}`;
  if (nativeShareButton && navigator.share) nativeShareButton.hidden = false;
}

// Share to Instagram — uses native share on mobile, opens Instagram + copies text on desktop
function shareToInstagram(playerWon) {
  const shareText = buildShareText(playerWon);

  if (navigator.share) {
    navigator.share({ title: 'Зборци', text: shareText, url: GAME_SHARE_URL }).catch(() => {});
    return;
  }
  // Desktop: open Instagram first (while still in click handler to avoid popup block),
  // then copy text so the user can paste it into the new tab
  window.open('https://www.instagram.com/', '_blank');
  navigator.clipboard.writeText(shareText + '\n' + GAME_SHARE_URL)
    .then(() => showShareToast('✓ Копирано — залепи на Instagram!'))
    .catch(() => showShareToast('Залепи го резултатот на Instagram'));
}

// Show a brief toast notification after a share action
function showShareToast(toastMessage) {
  const shareToastEl = document.getElementById('shareToast');
  if (!shareToastEl) return;

  shareToastEl.textContent = toastMessage;
  shareToastEl.classList.add('show');
  clearTimeout(showShareToast._hideTimer);
  showShareToast._hideTimer = setTimeout(() => shareToastEl.classList.remove('show'), 2800);
}

// Copy the share text to the clipboard
function copyShareText(playerWon) {
  const shareText = buildShareText(playerWon);
  navigator.clipboard.writeText(shareText)
    .then(() => showShareToast('✓ Копирано!'))
    .catch(() => showShareToast('Грешка при копирање'));
}

// Facebook strips custom share text — auto-copy first so the user can paste it into their post
function prepFacebookShare(playerWon) {
  const shareText = buildShareText(playerWon);
  navigator.clipboard.writeText(shareText)
    .then(() => showShareToast('✓ Копирано — залепи во објавата на Facebook'))
    .catch(() => showShareToast('Залепи го резултатот во објавата'));
}

// Use the native share sheet if available, otherwise fall back to clipboard copy
async function openNativeShare(playerWon) {
  if (!navigator.share) return copyShareText(playerWon);
  try {
    await navigator.share({
      title : 'Зборци',
      text  : buildShareText(playerWon),
      url   : GAME_SHARE_URL,
    });
  } catch (_) { /* user cancelled */ }
}


// ============================================================
//  COUNTDOWN TIMER
// ============================================================

const activeCountdownTimers = {};

// Start a live countdown to midnight inside an element, replacing any existing one
function startCountdown(targetElementId) {
  clearInterval(activeCountdownTimers[targetElementId]);

  function tickCountdown() {
    const rightNow         = new Date();
    const nextMidnight     = new Date(rightNow);
    nextMidnight.setHours(24, 0, 0, 0);
    const millisecondsLeft = nextMidnight - rightNow;

    const hoursLeft   = String(Math.floor(millisecondsLeft / 3600000)).padStart(2, '0');
    const minutesLeft = String(Math.floor((millisecondsLeft % 3600000) / 60000)).padStart(2, '0');
    const secondsLeft = String(Math.floor((millisecondsLeft % 60000) / 1000)).padStart(2, '0');

    const countdownEl = document.getElementById(targetElementId);
    if (countdownEl) countdownEl.textContent = hoursLeft + ':' + minutesLeft + ':' + secondsLeft;
  }

  tickCountdown();
  activeCountdownTimers[targetElementId] = setInterval(tickCountdown, 1000);
}


// ============================================================
//  RESET GAME
// ============================================================

function resetGame() {
  // Remove all existing tile DOM elements
  tiles.forEach(tile => {
    if (tileElements[tile.id]) {
      tileElements[tile.id].remove();
      delete tileElements[tile.id];
    }
  });

  tiles                 = [];
  tileElements          = {};
  nextTileId            = 0;
  score                 = 0;
  gameWon               = false;
  animationInProgress   = false;
  totalMoveCount        = 0;
  highestTileLevel      = 0;
  previousUnlockedCount = 0;
  currentDisplayedScore = 0;

  spawnRandomTile();
  spawnRandomTile();
  renderTiles(true);
  renderUnlockedLetters();
  document.getElementById('msg-2048').textContent = '';
}


// ============================================================
//  INPUT EVENTS
// ============================================================

// Keyboard arrow key support
document.addEventListener('keydown', keyboardEvent => {
  const arrowKeyToDirection = {
    ArrowLeft  : 'left',
    ArrowRight : 'right',
    ArrowUp    : 'up',
    ArrowDown  : 'down',
  };
  const direction = arrowKeyToDirection[keyboardEvent.key];
  if (direction) { keyboardEvent.preventDefault(); move(direction); }
});

// Touch/swipe support
let touchStartX      = 0;
let touchStartY      = 0;
let touchIsActive    = false;

const swipeTargetBoard = document.getElementById('board-container');
if (swipeTargetBoard) {

  swipeTargetBoard.addEventListener('touchstart', touchEvent => {
    // Prevent the browser from starting a scroll gesture immediately.
    // iOS Safari commits to scrolling on touchstart — calling preventDefault
    // only on touchmove is too late on that platform.
    touchEvent.preventDefault();
    touchStartX   = touchEvent.touches[0].clientX;
    touchStartY   = touchEvent.touches[0].clientY;
    touchIsActive = true;
  }, { passive: false });

  swipeTargetBoard.addEventListener('touchmove', touchEvent => {
    // Belt-and-suspenders: keep blocking scroll throughout the gesture.
    if (touchIsActive) touchEvent.preventDefault();
  }, { passive: false });

  swipeTargetBoard.addEventListener('touchend', touchEvent => {
    if (!touchIsActive) return;
    touchIsActive = false;

    const swipeDeltaX     = touchEvent.changedTouches[0].clientX - touchStartX;
    const swipeDeltaY     = touchEvent.changedTouches[0].clientY - touchStartY;
    const swipeIsTooShort = Math.max(Math.abs(swipeDeltaX), Math.abs(swipeDeltaY)) < 30;
    if (swipeIsTooShort) return;

    const swipeDirection = Math.abs(swipeDeltaX) > Math.abs(swipeDeltaY)
      ? (swipeDeltaX > 0 ? 'right' : 'left')
      : (swipeDeltaY > 0 ? 'down'  : 'up');
    move(swipeDirection);
  }, { passive: false });

  swipeTargetBoard.addEventListener('touchcancel', () => { touchIsActive = false; }, { passive: true });
}


// ============================================================
//  INITIALIZATION
// ============================================================

initBoard();

// Start the game after the daily word has been set
function startGame() {
  buildWordStages();
  resetGame();

  const savedTodayResult = JSON.parse(localStorage.getItem(STORAGE_KEY_RESULT) || 'null');

  if (savedTodayResult) {
    // The player already finished today — restore the final state and show the result modal
    gameFinished          = true;
    lockBoard();
    score                 = savedTodayResult.score        || 0;
    totalMoveCount        = savedTodayResult.moves        || 0;
    highestTileLevel      = savedTodayResult.highestLevel || (savedTodayResult.result === 'win' ? dailyWord.length : 0);
    currentDisplayedScore = score;

    animateScoreTo(score);
    renderUnlockedLetters();

    // Logged-in users see the result modal sooner (no login prompt delay needed)
    const resultModalDelay = localStorage.getItem('zborci_user') ? 400 : 1700;

    if (savedTodayResult.result === 'win') {
      renderWordLetterChips('win-word-chips');
      document.getElementById('win-def').textContent   = dailyDefinition;
      document.getElementById('win-score').textContent = savedTodayResult.score;
      updateShareLinks(true);
      startCountdown('win-countdown');
      setTimeout(() => openModal('winModal'), resultModalDelay);
    } else {
      renderWordLetterChips('go-word-chips');
      document.getElementById('go-def').textContent = dailyDefinition;
      updateShareLinks(false);
      startCountdown('go-countdown');
      setTimeout(() => openModal('gameOverModal'), resultModalDelay);
    }

  } else {
    // No finished result — try to restore an in-progress session
    const inProgressStateRestored = loadGameState();
    if (inProgressStateRestored) {
      renderTiles(false);
      renderUnlockedLetters();
    }

    const firstTimeVisitor = !localStorage.getItem(STORAGE_KEY_SEEN);
    if (firstTimeVisitor) {
      setTimeout(() => openModal('howToPlayModal'), 600);
    }
  }
}

let gameHasBeenInitialized = false;

// Load today's word from Firestore then start the game
async function loadWordAndStartGame() {
  if (gameHasBeenInitialized) return;
  gameHasBeenInitialized = true;

  // Force today's word to "љубеж" for 2026-05-01; the random system resumes after
  if (todayDateString === '2026-05-01') {
    try { await window.firebaseForceSetTodayWord?.('љубеж'); } catch (_) {}
  }

  try {
    const firestoreWordData = await window.firebaseGetTodaysGameWord?.();
    const wordDataIsValid   = firestoreWordData?.word?.length >= 3;
    if (wordDataIsValid) {
      dailyWord       = firestoreWordData.word;
      dailyDefinition = firestoreWordData.definition || '';
    }
  } catch (_) {}

  if (!dailyWord) {
    document.getElementById('msg-2048').textContent =
      'Зборот не може да се вчита. Обиди се повторно подоцна.';
    return;
  }

  // Cross-device play prevention: if this device has no local result but the
  // user is logged in, check Firebase to see if they already played today
  const noLocalResultYet = !localStorage.getItem(STORAGE_KEY_RESULT);
  if (noLocalResultYet) {
    try {
      const cloudResult = await window.firebaseGetTodaysResultForCurrentUser?.();
      if (cloudResult) {
        localStorage.setItem(STORAGE_KEY_RESULT, JSON.stringify(cloudResult));
      }
    } catch (_) {}
  }

  startGame();

  // Show login prompt for returning guests (first-timers see it after instructions)
  const userIsGuest          = !localStorage.getItem('zborci_user');
  const userHasSeenInstructions = localStorage.getItem(STORAGE_KEY_SEEN);
  if (userIsGuest && userHasSeenInstructions) {
    setTimeout(() => openModal('loginModal'), 400);
  }
}

window.onFirebaseReady = loadWordAndStartGame;

// Safety net: if Firebase hasn't resolved within 3 seconds, try to start anyway
setTimeout(loadWordAndStartGame, 3000);


// ============================================================
//  RESIZE OBSERVER — reposition tiles on board resize
//  Snaps tiles to their new pixel positions immediately so they
//  don't animate/glitch from old positions to new ones.
// ============================================================

(function () {
  const boardContainer = document.getElementById('board-container');
  if (!boardContainer || typeof ResizeObserver === 'undefined') return;

  // Start at 0 so the first time the board gets a real size the observer
  // always fires, even if clientWidth was 0 when this IIFE ran (tablet/mobile
  // CSS grid hasn't computed yet at script-parse time).
  let previousBoardWidth = 0;

  new ResizeObserver(() => {
    const newBoardWidth     = boardContainer.clientWidth;
    // Skip invalid measurements and no-change events
    if (newBoardWidth <= 0 || newBoardWidth === previousBoardWidth) return;

    previousBoardWidth = newBoardWidth;

    // Disable transitions on every tile so they snap — no sliding from old positions
    Object.values(tileElements).forEach(tileEl => {
      tileEl.style.transition = 'none';
    });
    renderTiles(false);

    // Re-enable transitions after the browser has repainted
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        Object.values(tileElements).forEach(tileEl => {
          tileEl.style.transition = '';
        });
      });
    });
  }).observe(boardContainer);
})();