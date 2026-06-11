const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const GRID_ROWS = 5;
const GRID_COLS = 9;
const SKEW_X = 14;
const ROW_OFFSET = 0.95;

const UI_Y = 10;
const UI_H = 120;
const CARD_Y = 55;
const CARD_H = 35;
const CARD_W = 100;
const CARD_GAP = 110;
const SHOVEL_X = 380;
const SHOVEL_W = 60;

const WAVE_DURATION_MS = 35000;
const BASE_SPAWN_MS = 6000;
const MIN_SPAWN_MS = 1200;
const SPAWN_REDUCE_MS = 400;
const NATURAL_SUN_MS = 9000;
const SUNFLOWER_SUN_MS = 4000;
const SUN_VALUE = 25;

let viewW = 0;
let viewH = 0;
let cellW = 0;
let cellH = 0;
let gridX = 0;
let gridY = 165;

let isGameOver = false;
let currentWave = 1;
let waveTimer = 0;
let spawnInterval = BASE_SPAWN_MS;
let lastSpawnTime = 0;
let naturalSunTimer = 0;
let sunflowerSunTimer = 0;
let sunPoints = 150;

let plants = [];
let zombies = [];
let projectiles = [];
let suns = [];
let mowers = [];

const waveBanner = {
    state: 'in',
    alpha: 0,
    timer: 0,
    fadeIn: 500,
    hold: 1400,
    fadeOut: 700,
};

const gameOverFX = { active: false, alpha: 0, scale: 0 };

function makeImage(src) {
    const img = new Image();
    img.loaded = false;
    img.onload = () => { img.loaded = true; };
    img.onerror = () => { img.loaded = false; };
    img.src = src;
    return img;
}

const IMG = {
    bg: makeImage('all_image/background.png'),
    zombie: makeImage('all_image/zombie.png'),
    sun: makeImage('all_image/sun.webp'),
    shovel: makeImage('all_image/111px-Shovel2.webp'),
    mower: makeImage('all_image/zandi.webp'),
    gameover: makeImage('golden.jpg'),
    sunflower: makeImage('all_image/sunflower.webp'),
    plant: makeImage('all_image/plant.svg'),
    potato: makeImage('all_image/potato.png'),
};

const PLANTS = {
    sunflower: { name: '해바라기', cost: 50, color: '#FFD700', imgKey: 'sunflower', maxHp: 100, shootInterval: 0 },
    plant: { name: '완두콩', cost: 100, color: '#00C853', imgKey: 'plant', maxHp: 300, shootInterval: 1200 },
    potato: { name: '감자벽', cost: 75, color: '#D2B48C', imgKey: 'potato', maxHp: 1000, shootInterval: 0 },
};
const PLANT_TYPES = Object.keys(PLANTS);

let selectedType = 'plant';
let shovelMode = false;
let cachedRect = null;
let lastFrameTime = 0;

function getRect() {
    if (!cachedRect) cachedRect = canvas.getBoundingClientRect();
    return cachedRect;
}

function cellCX(col, row) {
    return gridX + col * cellW + (GRID_ROWS - 1 - row) * SKEW_X + cellW / 2;
}

function cellCY(row) {
    return gridY + row * cellH * ROW_OFFSET + cellH / 2;
}

function toCell(mx, my) {
    const row = Math.floor((my - gridY) / (cellH * ROW_OFFSET));
    if (row < 0 || row >= GRID_ROWS) return null;

    const col = Math.floor((mx - gridX - (GRID_ROWS - 1 - row) * SKEW_X) / cellW);
    if (col < 0 || col >= GRID_COLS) return null;

    return { col, row };
}

function mowerInitX(row) {
    return gridX + (GRID_ROWS - 1 - row) * SKEW_X - 275;
}

function mowerInitY(row) {
    return gridY + row * cellH * ROW_OFFSET + cellH / 2 - 182;
}

function gameOverLineX(row) {
    return gridX + (GRID_ROWS - 1 - row) * SKEW_X - 50;
}

function init() {
    resize();
    spawnMowers();

    window.addEventListener('resize', onResize);
    canvas.addEventListener('pointerdown', onPointerDown);

    lastSpawnTime = performance.now();
    lastFrameTime = lastSpawnTime;
    requestAnimationFrame(loop);
}

function onResize() {
    resize();
    cachedRect = null;

    for (const mower of mowers) {
        if (!mower.triggered) mower.x = mowerInitX(mower.row);
        mower.y = mowerInitY(mower.row);
    }
    for (const plant of plants) {
        plant.x = cellCX(plant.col, plant.row);
        plant.y = cellCY(plant.row) + 5;
    }
    for (const zombie of zombies) {
        zombie.y = zombieY(zombie.row);
    }
}

function resize() {
    viewW = Math.max(720, window.innerWidth);
    viewH = Math.max(520, window.innerHeight);
    canvas.width = viewW;
    canvas.height = viewH;

    gridY = 165;
    cellW = Math.max(58, Math.floor((viewW - 250) / (GRID_COLS + 4)));
    cellH = Math.max(58, Math.floor((viewH - gridY - 80) / GRID_ROWS));
    gridX = 205 + cellW * 3;
}

function zombieY(row) {
    return gridY + row * cellH * ROW_OFFSET + cellH / 2 - 135;
}

function spawnMowers() {
    mowers = [];
    for (let row = 0; row < GRID_ROWS; row++) {
        mowers.push({
            row,
            x: mowerInitX(row),
            y: mowerInitY(row),
            w: 390,
            h: 285,
            speed: 0,
            triggered: false,
            active: true,
        });
    }
}

function spawnZombie() {
    const row = Math.floor(Math.random() * GRID_ROWS);
    const delta = currentWave - 1;
    const hp = 120 + delta * 30 + Math.floor(delta / 3) * 50;
    const speed = 0.45 + Math.min(delta * 0.08, 0.55);

    zombies.push({
        x: viewW,
        y: zombieY(row),
        row,
        w: 140,
        h: 190,
        hp,
        maxHp: hp,
        speed,
    });
}

function spawnWaveZombies() {
    spawnZombie();
    if (currentWave >= 4 && Math.random() < 0.35) spawnZombie();
    if (currentWave >= 7 && Math.random() < 0.2) spawnZombie();
}

function spawnNaturalSun() {
    if (isGameOver) return;

    const maxY = Math.max(gridY + 80, viewH * 0.55);
    suns.push({
        x: Math.random() * Math.max(1, viewW - 250) + 120,
        y: -44,
        targetY: Math.random() * Math.max(1, maxY - gridY - 20) + gridY + 10,
        speed: 0.8,
        landed: null,
        radius: 30,
        w: 44,
        h: 44,
    });
}

function spawnSunflowerSuns() {
    if (isGameOver) return;

    for (const plant of plants) {
        if (plant.type !== 'sunflower') continue;
        suns.push({
            x: plant.x + (Math.random() * 40 - 20),
            y: plant.y,
            targetY: plant.y + 40,
            speed: 0.7,
            landed: null,
            radius: 30,
            w: 44,
            h: 44,
        });
    }
}

function onPointerDown(event) {
    if (isGameOver) {
        resetGame();
        return;
    }

    const { mx, my } = pointerToCanvas(event);

    if (collectSun(mx, my)) return;
    if (handleUiClick(mx, my)) return;

    const cell = toCell(mx, my);
    if (!cell) return;

    const plantIndex = plants.findIndex(plant => plant.col === cell.col && plant.row === cell.row);
    if (shovelMode) {
        if (plantIndex > -1) {
            plants.splice(plantIndex, 1);
            shovelMode = false;
        }
        return;
    }

    const cfg = PLANTS[selectedType];
    if (plantIndex === -1 && sunPoints >= cfg.cost) {
        sunPoints -= cfg.cost;
        plants.push({
            col: cell.col,
            row: cell.row,
            x: cellCX(cell.col, cell.row),
            y: cellCY(cell.row) + 5,
            type: selectedType,
            hp: cfg.maxHp,
            maxHp: cfg.maxHp,
            lastShot: 0,
            shootInterval: cfg.shootInterval,
        });
    }
}

function pointerToCanvas(event) {
    const rect = getRect();
    return {
        mx: (event.clientX - rect.left) * (canvas.width / rect.width),
        my: (event.clientY - rect.top) * (canvas.height / rect.height),
    };
}

function collectSun(mx, my) {
    for (let i = suns.length - 1; i >= 0; i--) {
        const sun = suns[i];
        const cx = sun.x + sun.w / 2;
        const cy = sun.y + sun.h / 2;
        const dx = mx - cx;
        const dy = my - cy;

        if (dx * dx + dy * dy <= sun.radius * sun.radius) {
            sunPoints += SUN_VALUE;
            suns.splice(i, 1);
            return true;
        }
    }
    return false;
}

function handleUiClick(mx, my) {
    if (my < CARD_Y || my > CARD_Y + CARD_H) return false;

    const cardIndex = Math.floor((mx - 30) / CARD_GAP);
    if (cardIndex >= 0 && cardIndex < PLANT_TYPES.length) {
        const localX = (mx - 30) % CARD_GAP;
        if (localX >= 0 && localX <= CARD_W) {
            selectedType = PLANT_TYPES[cardIndex];
            shovelMode = false;
            return true;
        }
    }

    if (mx >= SHOVEL_X && mx <= SHOVEL_X + SHOVEL_W) {
        shovelMode = !shovelMode;
        return true;
    }

    return true;
}

function resetGame() {
    isGameOver = false;
    currentWave = 1;
    waveTimer = 0;
    spawnInterval = BASE_SPAWN_MS;
    lastSpawnTime = performance.now();
    naturalSunTimer = 0;
    sunflowerSunTimer = 0;
    sunPoints = 150;
    plants = [];
    zombies = [];
    projectiles = [];
    suns = [];
    selectedType = 'plant';
    shovelMode = false;
    gameOverFX.active = false;
    gameOverFX.alpha = 0;
    gameOverFX.scale = 0;
    startWaveBanner();
    spawnMowers();
}

function update(now, dt) {
    if (isGameOver) {
        if (gameOverFX.active) {
            gameOverFX.scale = Math.min(gameOverFX.scale + 0.4 * dt, 10);
            gameOverFX.alpha = Math.min(gameOverFX.alpha + 0.08 * dt, 0.95);
        }
        return;
    }

    updateWaveBanner(dt);
    updateWave(now);
    updateSunTimers(dt);
    updateSuns(now, dt);
    updateShooting(now);
    updateProjectiles(dt);
    updateMowers(dt);
    updateZombies(dt);
}

function updateWave(now) {
    waveTimer += now - lastFrameTime;
    if (waveTimer >= WAVE_DURATION_MS) {
        currentWave++;
        waveTimer = 0;
        spawnInterval = Math.max(MIN_SPAWN_MS, BASE_SPAWN_MS - currentWave * SPAWN_REDUCE_MS);
        startWaveBanner();
    }

    if (now - lastSpawnTime > spawnInterval) {
        spawnWaveZombies();
        lastSpawnTime = now;
    }
}

function updateSunTimers(dt) {
    const elapsed = dt * 16.667;
    naturalSunTimer += elapsed;
    sunflowerSunTimer += elapsed;

    if (naturalSunTimer >= NATURAL_SUN_MS) {
        naturalSunTimer %= NATURAL_SUN_MS;
        spawnNaturalSun();
    }
    if (sunflowerSunTimer >= SUNFLOWER_SUN_MS) {
        sunflowerSunTimer %= SUNFLOWER_SUN_MS;
        spawnSunflowerSuns();
    }
}

function startWaveBanner() {
    waveBanner.state = 'in';
    waveBanner.alpha = 0;
    waveBanner.timer = 0;
}

function updateWaveBanner(dt) {
    const banner = waveBanner;
    if (!banner.state) return;

    banner.timer += dt * 16.667;

    if (banner.state === 'in') {
        banner.alpha = banner.timer / banner.fadeIn;
        if (banner.timer >= banner.fadeIn) {
            banner.state = 'hold';
            banner.timer = 0;
            banner.alpha = 1;
        }
    } else if (banner.state === 'hold') {
        if (banner.timer >= banner.hold) {
            banner.state = 'out';
            banner.timer = 0;
        }
    } else if (banner.state === 'out') {
        banner.alpha = 1 - banner.timer / banner.fadeOut;
        if (banner.timer >= banner.fadeOut) {
            banner.state = null;
            banner.alpha = 0;
        }
    }
}

function updateSuns(now, dt) {
    for (let i = suns.length - 1; i >= 0; i--) {
        const sun = suns[i];
        if (sun.y < sun.targetY) {
            sun.y = Math.min(sun.targetY, sun.y + sun.speed * dt);
        } else {
            if (sun.landed === null) sun.landed = now;
            if (now - sun.landed > 6000) suns.splice(i, 1);
        }
    }
}

function updateShooting(now) {
    const frontX = new Array(GRID_ROWS).fill(Infinity);
    for (const zombie of zombies) {
        if (zombie.x < frontX[zombie.row]) frontX[zombie.row] = zombie.x;
    }

    for (const plant of plants) {
        if (plant.shootInterval === 0) continue;
        const front = frontX[plant.row];
        if (front < Infinity && front > plant.x && now - plant.lastShot > plant.shootInterval) {
            projectiles.push({ x: plant.x + 20, y: plant.y - 10, row: plant.row, speed: 5, dmg: 25 });
            plant.lastShot = now;
        }
    }
}

function updateProjectiles(dt) {
    const zombiesByRow = Array.from({ length: GRID_ROWS }, () => []);
    for (const zombie of zombies) zombiesByRow[zombie.row].push(zombie);

    for (let i = projectiles.length - 1; i >= 0; i--) {
        const projectile = projectiles[i];
        projectile.x += projectile.speed * dt;

        if (projectile.x > viewW) {
            projectiles.splice(i, 1);
            continue;
        }

        const hitZombie = zombiesByRow[projectile.row].find(
            zombie => projectile.x >= zombie.x && projectile.x <= zombie.x + zombie.w
        );
        if (!hitZombie) continue;

        hitZombie.hp -= projectile.dmg;
        if (hitZombie.hp <= 0) hitZombie.dead = true;
        projectiles.splice(i, 1);
    }

    zombies = zombies.filter(zombie => !zombie.dead);
}

function updateMowers(dt) {
    for (const mower of mowers) {
        if (!mower.active || !mower.triggered) continue;

        mower.x += mower.speed * dt;
        if (mower.x > viewW) {
            mower.active = false;
            continue;
        }

        for (const zombie of zombies) {
            if (zombie.row === mower.row && zombie.x <= mower.x + 120 && zombie.x + zombie.w >= mower.x + 50) {
                zombie.dead = true;
            }
        }
    }

    zombies = zombies.filter(zombie => !zombie.dead);
}

function updateZombies(dt) {
    const plantsByRow = Array.from({ length: GRID_ROWS }, () => []);
    for (const plant of plants) plantsByRow[plant.row].push(plant);

    for (const zombie of zombies) {
        const target = plantsByRow[zombie.row].find(
            plant => zombie.x <= plant.x + 10 && zombie.x + zombie.w >= plant.x - 40
        );

        if (target) {
            target.hp -= (1.2 + (currentWave - 1) * 0.08) * dt;
            if (target.hp <= 0) target.dead = true;
        } else {
            zombie.x -= zombie.speed * dt;
        }

        const mower = mowers.find(item => item.row === zombie.row && item.active);
        if (mower && !mower.triggered && zombie.x < mower.x + mower.w) {
            mower.triggered = true;
            mower.speed = 5;
        } else if (!mower && zombie.x < gameOverLineX(zombie.row)) {
            triggerGameOver();
        }
    }

    plants = plants.filter(plant => !plant.dead);
}

function triggerGameOver() {
    if (isGameOver) return;
    isGameOver = true;
    gameOverFX.active = true;
    gameOverFX.alpha = 0;
    gameOverFX.scale = 0;
}

function draw(now) {
    ctx.clearRect(0, 0, viewW, viewH);

    drawBackground();
    drawUI();
    drawMowers();
    drawPlants();
    drawZombies();
    drawProjectiles();
    drawSuns(now);
    drawWaveBanner();

    if (isGameOver) drawGameOver();
}

function drawBackground() {
    if (IMG.bg.loaded) {
        ctx.drawImage(IMG.bg, 0, 0, viewW, viewH);
        return;
    }

    ctx.fillStyle = '#228B22';
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 1;
    for (let row = 0; row <= GRID_ROWS; row++) {
        const y = gridY + row * cellH * ROW_OFFSET;
        ctx.beginPath();
        ctx.moveTo(gridX + (GRID_ROWS - row) * SKEW_X, y);
        ctx.lineTo(gridX + (GRID_ROWS - row) * SKEW_X + GRID_COLS * cellW, y);
        ctx.stroke();
    }
    for (let col = 0; col <= GRID_COLS; col++) {
        ctx.beginPath();
        ctx.moveTo(gridX + col * cellW + GRID_ROWS * SKEW_X, gridY);
        ctx.lineTo(gridX + col * cellW, gridY + GRID_ROWS * cellH * ROW_OFFSET);
        ctx.stroke();
    }
}

function drawUI() {
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(10, UI_Y, viewW - 20, UI_H);

    ctx.fillStyle = '#FFD700';
    ctx.font = 'bold 20px Arial';
    ctx.fillText(`햇빛 ${sunPoints}`, 30, 40);

    ctx.fillStyle = '#FF6A00';
    ctx.fillText(`WAVE ${currentWave}`, 500, 40);

    const barW = 160;
    const barX = 490;
    const barY = 48;
    const progress = Math.min(1, waveTimer / WAVE_DURATION_MS);
    ctx.fillStyle = '#333';
    ctx.fillRect(barX, barY, barW, 8);
    ctx.fillStyle = '#FF6A00';
    ctx.fillRect(barX, barY, barW * progress, 8);

    let cardX = 30;
    for (const type of PLANT_TYPES) {
        const cfg = PLANTS[type];
        const selected = !shovelMode && selectedType === type;
        const canAfford = sunPoints >= cfg.cost;

        ctx.fillStyle = selected ? '#8B0000' : (canAfford ? '#444' : '#2a2a2a');
        ctx.fillRect(cardX, CARD_Y, CARD_W, CARD_H);

        if (selected) {
            ctx.strokeStyle = '#FFD700';
            ctx.lineWidth = 2;
            ctx.strokeRect(cardX, CARD_Y, CARD_W, CARD_H);
        }

        ctx.globalAlpha = canAfford ? 1 : 0.45;
        ctx.fillStyle = '#FFF';
        ctx.font = '11px Arial';
        ctx.fillText(cfg.name, cardX + 5, CARD_Y + 14);
        ctx.fillStyle = canAfford ? '#FFD700' : '#FF6060';
        ctx.fillText(`햇빛 ${cfg.cost}`, cardX + 5, CARD_Y + 28);
        ctx.globalAlpha = 1;

        cardX += CARD_GAP;
    }

    ctx.fillStyle = shovelMode ? '#8B0000' : '#444';
    ctx.fillRect(SHOVEL_X, CARD_Y, SHOVEL_W, CARD_H);
    if (shovelMode) {
        ctx.strokeStyle = '#FFD700';
        ctx.lineWidth = 2;
        ctx.strokeRect(SHOVEL_X, CARD_Y, SHOVEL_W, CARD_H);
    }

    if (IMG.shovel.loaded) {
        ctx.drawImage(IMG.shovel, SHOVEL_X + 15, CARD_Y + 2, 30, 30);
    } else {
        ctx.fillStyle = '#FFF';
        ctx.font = '12px Arial';
        ctx.fillText('삽', SHOVEL_X + 22, CARD_Y + 22);
    }
}

function drawWaveBanner() {
    const banner = waveBanner;
    if (!banner.state && banner.alpha <= 0) return;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, banner.alpha));

    const bannerH = 110;
    const bannerY = viewH / 2 - bannerH / 2;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(0, bannerY, viewW, bannerH);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 64px Arial';
    ctx.fillStyle = '#FF6A00';
    ctx.shadowColor = 'rgba(255,100,0,0.6)';
    ctx.shadowBlur = 18;
    ctx.fillText(`WAVE ${currentWave}`, viewW / 2, viewH / 2 - 12);
    ctx.shadowBlur = 0;

    ctx.font = '22px Arial';
    ctx.fillStyle = '#FFD700';
    ctx.fillText(waveSubtitle(currentWave), viewW / 2, viewH / 2 + 32);
    ctx.restore();
}

function waveSubtitle(wave) {
    if (wave === 1) return '준비하세요!';
    if (wave === 2) return '좀비들이 더 몰려옵니다';
    if (wave === 3) return '속도가 빨라지고 있어요';
    if (wave === 5) return '대규모 침공 시작!';
    if (wave === 7) return '강한 좀비 무리 등장!';
    if (wave % 5 === 0) return `${wave}웨이브, 한계를 시험합니다`;
    return '좀비가 더 강해졌습니다';
}

function drawMowers() {
    for (const mower of mowers) {
        if (!mower.active) continue;
        if (IMG.mower.loaded) {
            ctx.drawImage(IMG.mower, mower.x, mower.y, mower.w, mower.h);
        } else {
            ctx.fillStyle = '#808080';
            ctx.fillRect(mower.x, mower.y, mower.w, mower.h);
            ctx.fillStyle = '#FFF';
            ctx.font = '14px Arial';
            ctx.fillText('Mower', mower.x + mower.w / 2 - 20, mower.y + mower.h / 2);
        }
    }
}

function drawPlants() {
    for (const plant of plants) {
        const cfg = PLANTS[plant.type];
        const img = IMG[cfg.imgKey];

        if (img.loaded) {
            ctx.drawImage(img, plant.x - 30, plant.y - 45, 60, 90);
        } else {
            ctx.beginPath();
            ctx.arc(plant.x, plant.y, 25, 0, Math.PI * 2);
            ctx.fillStyle = cfg.color;
            ctx.fill();
        }

        drawHealthBar(plant.x - 25, plant.y - 65, 50, 5, plant.hp / plant.maxHp);
    }
}

function drawZombies() {
    for (const zombie of zombies) {
        if (IMG.zombie.loaded) {
            ctx.drawImage(IMG.zombie, zombie.x, zombie.y, zombie.w, zombie.h);
        } else {
            ctx.fillStyle = '#4B5320';
            ctx.fillRect(zombie.x, zombie.y, zombie.w, zombie.h);
        }

        drawHealthBar(zombie.x + (zombie.w - 50) / 2, zombie.y - 10, 50, 4, zombie.hp / zombie.maxHp);
    }
}

function drawHealthBar(x, y, w, h, pct) {
    const clamped = Math.max(0, Math.min(1, pct));
    ctx.fillStyle = '#600';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = clamped > 0.5 ? '#0D0' : clamped > 0.25 ? '#DD0' : '#F60';
    ctx.fillRect(x, y, clamped * w, h);
}

function drawProjectiles() {
    ctx.fillStyle = '#7FFF00';
    for (const projectile of projectiles) {
        ctx.beginPath();
        ctx.arc(projectile.x, projectile.y, 6, 0, Math.PI * 2);
        ctx.fill();
    }
}

function drawSuns(now) {
    for (const sun of suns) {
        let alpha = 1;
        if (sun.landed !== null) {
            const elapsed = now - sun.landed;
            if (elapsed > 3000) alpha = 0.6 + Math.sin(elapsed * 0.015) * 0.4;
        }

        ctx.save();
        ctx.globalAlpha = Math.max(0.1, Math.min(1, alpha));
        if (IMG.sun.loaded) {
            ctx.drawImage(IMG.sun, sun.x, sun.y, sun.w, sun.h);
        } else {
            ctx.beginPath();
            ctx.arc(sun.x + 22, sun.y + 22, 18, 0, Math.PI * 2);
            ctx.fillStyle = '#FFD700';
            ctx.fill();
        }
        ctx.restore();
    }
}

function drawGameOver() {
    const img = IMG.gameover;
    if (gameOverFX.active && img.loaded) {
        const cx = viewW / 2;
        const cy = viewH / 2;
        const diag = Math.sqrt(viewW ** 2 + viewH ** 2);
        const imgDiag = Math.sqrt(img.width ** 2 + img.height ** 2);
        const coverScale = Math.max(1.5, diag / imgDiag);
        const scale = gameOverFX.scale;

        ctx.save();
        ctx.globalAlpha = Math.min(0.95, gameOverFX.alpha);
        ctx.drawImage(
            img,
            cx - img.width * scale / 2,
            cy - img.height * scale / 2,
            img.width * scale,
            img.height * scale
        );
        ctx.restore();

        if (scale >= coverScale) drawGameOverText();
    } else {
        drawGameOverText();
    }
}

function drawGameOverText() {
    ctx.fillStyle = 'rgba(0,0,0,0.82)';
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.textAlign = 'center';
    ctx.font = 'bold 64px Arial';
    ctx.fillStyle = '#FF3300';
    ctx.shadowColor = 'rgba(255,50,0,0.5)';
    ctx.shadowBlur = 20;
    ctx.fillText('GAME OVER', viewW / 2, viewH / 2 - 40);
    ctx.shadowBlur = 0;

    ctx.font = '34px Arial';
    ctx.fillStyle = '#FFD700';
    ctx.fillText(`최종 웨이브 ${currentWave}`, viewW / 2, viewH / 2 + 30);

    ctx.font = '20px Arial';
    ctx.fillStyle = '#AAA';
    ctx.fillText('클릭하면 다시 시작합니다', viewW / 2, viewH / 2 + 80);
    ctx.textAlign = 'left';
}

function loop(now) {
    const dt = Math.min(3, Math.max(0.25, (now - lastFrameTime) / 16.667 || 1));
    update(now, dt);
    draw(now);
    lastFrameTime = now;
    requestAnimationFrame(loop);
}

window.addEventListener('load', init);
