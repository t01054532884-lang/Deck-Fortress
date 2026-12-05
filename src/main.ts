// 시작점: 플랫폼 서비스 + 코어(1팀) + 화면 연결.
// 기본은 첫 시제품(웨이브 1 승리 → 종료). VITE_MAX_WAVE=8 로 빌드하면 8웨이브(A-5 측정용 W8 빌드).
import './ui/style.css';
import { createGameFactory, defaultContent } from './core';
import { createPlatform } from './platform';
import { GameApp } from './ui/app';

const maxWave = Number(import.meta.env.VITE_MAX_WAVE ?? 1) || 1;
const factory = createGameFactory(defaultContent(), { maxWave });
const tutorialFactory = createGameFactory(defaultContent(), { maxWave, tutorial: true });

const host = document.getElementById('app');
if (host) new GameApp(host, createPlatform(), factory, tutorialFactory);
