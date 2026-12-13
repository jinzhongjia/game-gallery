/* 等字体最多 1.5 秒再画封面，免得封面上的字用了替代字体 */
const wanted = ['400 40px "Archivo Black"', '700 40px "Cinzel"', '400 40px "DM Serif Display"', '700 40px "Space Grotesk"', "500 20px Inter", '700 20px "Noto Sans SC"'];
const loads = document.fonts && document.fonts.load ? Promise.all(wanted.map(f => document.fonts.load(f, "AZ游戏").catch(() => 0))) : Promise.resolve();
export const fontsReady: Promise<unknown> = Promise.race([loads, new Promise(r => setTimeout(r, 1500))]).catch(() => 0);
