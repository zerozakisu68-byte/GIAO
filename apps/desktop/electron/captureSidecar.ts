import { StringDecoder } from 'node:string_decoder';
import fs from 'node:fs';
import path from 'node:path';
import { launchElevatedScanner, type ScannerProcess } from './scannerTransport';
export class CaptureSidecar {
    private process: ScannerProcess | null = null;
    constructor(
        private readonly root: string,
        private readonly resources: string,
        private readonly getParentHwnd?: () => number | undefined
    ) { }
    get running() { return this.process !== null; }
    private executable() {
        const candidates = [path.join(this.resources, 'capture', 'giao-capture.exe'), path.join(this.root, 'capture', 'dist', 'giao-capture.exe')];
        return candidates.find(p => fs.existsSync(p));
    }
    available() { return Boolean(this.executable()); }
    run(onProgress: (value: unknown) => void): Promise<unknown> {
        if (this.running)
            throw new Error('抓包任务正在运行');
        const executable = this.executable();
        if (!executable)
            throw new Error('采集程序尚未构建，请先构建 giao-capture.exe');
        const folder = path.dirname(executable);
        const child = launchElevatedScanner({
            command: executable,
            args: ['--protocol', path.join(folder, 'protocol')],
            cwd: folder,
            env: process.env,
            label: '抓包采集程序',
            elevatorExe: executable,
            parentHwnd: this.getParentHwnd?.(),
        });
        this.process = child;
        return new Promise((resolve, reject) => {
            let buffer = '';
            let stderrText = '';
            const decoder = new StringDecoder('utf8');
            let finished = false;
            const finish = (error?: Error, value?: unknown) => {
                if (finished)
                    return;
                finished = true;
                clearTimeout(timer);
                if (this.process === child)
                    this.process = null;
                child.kill();
                error ? reject(error) : resolve(value);
            };
            const timer = setTimeout(() => finish(new Error('抓包等待超时，请重新开始后登录游戏')), 240000);
            child.on('error', error => finish(error));
            child.on('close', () => {
                const detail = stderrText.trim();
                finish(new Error(detail ? `采集已停止：${detail}` : '采集已停止，或管理员授权被取消'));
            });
            child.stdout.on('error', error => finish(error));
            child.stdin.on('error', error => finish(error));
            child.stderr.on('data', chunk => {
                if (stderrText.length < 4096) stderrText += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
            });
            child.stderr.on('error', error => finish(error));
            child.stdout.on('data', chunk => {
                buffer += decoder.write(chunk);
                if (Buffer.byteLength(buffer) > 32 * 1024 * 1024) {
                    finish(new Error('采集数据过大'));
                    return;
                }
                let at: number;
                while ((at = buffer.indexOf('\n')) >= 0) {
                    const line = buffer.slice(0, at);
                    buffer = buffer.slice(at + 1);
                    try {
                        const event = JSON.parse(line);
                        if (event.type === 'completed') {
                            finish(undefined, event);
                            return;
                        }
                        if (event.type === 'error') {
                            finish(new Error(String(event.message)));
                            return;
                        }
                        if (event.type === 'progress')
                            onProgress(event);
                    }
                    catch (error) {
                        finish(error instanceof Error ? error : new Error(String(error)));
                        return;
                    }
                }
            });
        });
    }
    stop() { this.process?.kill(); this.process = null; }
}
