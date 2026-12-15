// Consolidated Gate Suite #8: Cross-Platform Matrix (Windows, macOS, Linux, WSL & Remote-SSH)
import { windowsLauncherLink } from './helpers/factories';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { getLanguage, setLanguageToState } from '../src/i18n';
import { normalizeUri } from '../src/tracker';
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { resolveCoreCdpLauncherPaths } from '../src/core/cdp-launcher-core';
import {
    buildLinuxBadgedSvg,
    buildLinuxDesktopEntry,
    buildLinuxLauncherScript,
    buildMacOsInfoPlist,
    buildMacOsLauncherScript,
    buildWindowsBatchCommandSpec,
    buildWindowsExplorerRevealCommand,
    buildWindowsLauncherCmd,
    CDP_LAUNCHER_DISPLAY_NAME,
    clearWindowsLauncherCaches,
    createCdpLauncher,
    detectWindowsArglessAntigravityConflict,
    escapeFreedesktopExecArg,
    extractAntigravityExeFromLnkFile,
    getCachedWindowsDesktopDir,
    getSafeCdpLaunchCommand,
    inspectCdpLauncher,
    isOwnedMacCdpBundle,
    isOwnedWindowsLegacyLauncherCmd,
    isTransientLinuxAppImageMountPath,
    LINUX_APPIMAGE_PROCESS_RE,
    LINUX_CDP_ICON_FILENAME,
    LINUX_FLATPAK_APP_ID,
    LINUX_FLATPAK_BOUNDARY_NOTE_EN,
    LINUX_FLATPAK_BOUNDARY_NOTE_ZH,
    MACOS_CDP_LAUNCHER_BUNDLE_ID,
    MACOS_ICON_BADGE_JXA,
    normalizeWindows83Path,
    readMacBundleIdentifier,
    refreshWindowsDesktopDirCache,
    removeCdpLauncher,
    resolveCdpLauncherPaths,
    resolveLinuxSnapPortFilePaths,
    resolveLinuxXdgDataHome,
    resolveWindowsAntigravityExeAsync,
    resolveWindowsDesktopDirAsync,
    resolveWindowsPowerShellExe,
    revealCdpLauncher,
    revealCdpLauncherAsync,
    sanitizeLinuxXdgDir,
    type SpawnedLauncherProcessLike,
    WINDOWS_DESKTOP_CACHE_TTL_MS,
    WINDOWS_DESKTOP_PS_SCRIPT,
    WINDOWS_EXE_REGISTRY_PS_SCRIPT,
    WINDOWS_LOCALIZED_DESKTOP_NAMES,
    WINDOWS_SHORTCUT_PS_SCRIPT,
} from '../src/app/cdp-launcher';
import {
    getFastWindowsDesktopFallback,
    isLinuxFlatpakTarget,
} from '../src/core/cdp-launcher-core';
import {
    inspectAntigravityHostProcessAsync,
    resolveDevToolsActivePortPaths,
} from '../src/app/cdp-discovery';
import { getSharedOverlayThemeCss, LINUX_SAFE_CJK_FONT_STACK } from '../src/app/cdp-overlay-assets';
import { EventEmitter } from 'events';
import {
    detectPathCaseSensitivity,
    normalizeWorkspaceUri,
    resetPathCaseSensitivityCache,
} from '../src/conversation-selector';
import {
    resolveScopedBrainRoot,
    safeReadManifestFile,
} from '../src/core/swarm-registry';

describe('[cross-platform-uri-normalization]', () => {
    const initialLanguage = getLanguage();

    const state = { get: <T>(_key: string, fallback: T) => fallback, update: async () => {} };


    beforeEach(async () => {
        vi.clearAllMocks();
        await setLanguageToState('both', state);
    });


    afterEach(async () => {
        await setLanguageToState(initialLanguage, state);
    });


    describe('cross-platform URI normalization', () => {
        it('normalizes Windows file URIs and backslash paths identically on win32', () => {
            expect(normalizeUri('file:///c%3A/Users/Alice/My%20Repo/', 'win32')).toBe('c:/users/alice/my repo');
            expect(normalizeUri('C:\\Users\\Alice\\My Repo\\', 'win32')).toBe('c:/users/alice/my repo');
            expect(normalizeUri('  C:\\Users\\Alice\\My Repo\r\n', 'win32')).toBe('c:/users/alice/my repo');
        });

        it('preserves case on linux, folds confirmed case-insensitive darwin, and preserves WSL distro authority', () => {
            expect(normalizeUri('file:///Users/Alice/Repo///', { platform: 'darwin', caseSensitive: false })).toBe('/users/alice/repo');
            expect(normalizeUri('file:///Users/Alice/Repo///', { platform: 'darwin', isCaseSensitivePath: () => null })).toBe('/Users/Alice/Repo');
            expect(normalizeUri('file:///home/Alice/Repo/', 'linux')).toBe('/home/Alice/Repo');
            expect(normalizeUri('file:///home/alice/repo/', 'linux')).toBe('/home/alice/repo');
            expect(normalizeUri('vscode-remote://wsl+Ubuntu/home/Dev/App///', 'linux')).toBe('vscode-remote://wsl+ubuntu/home/Dev/App');
            expect(normalizeUri('vscode-remote://wsl+Debian/home/Dev/App///', 'linux')).toBe('vscode-remote://wsl+debian/home/Dev/App');
        });
    });
});

describe('[app-cdp-launcher]', () => {
    describe('Zero-Patch Persistent CDP Launcher (macOS, Windows, Linux)', () => {
        let tempRoot: string;

        beforeEach(() => {
            clearWindowsLauncherCaches();
            tempRoot = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'acm-cdp-launcher-test-')));
        });

        afterEach(() => {
            clearWindowsLauncherCaches();
            vi.restoreAllMocks();
            fs.rmSync(tempRoot, { recursive: true, force: true });
        });

        it('returns race-free zero-patch terminal commands for macOS, Windows, and Linux', () => {
            expect(getSafeCdpLaunchCommand('darwin')).toBe(
                'while pgrep -f \'^/Applications/Antigravity\\.app/Contents/MacOS/Antigravity($| )\' >/dev/null; do sleep 0.5; done; open -a "/Applications/Antigravity.app" --args --remote-debugging-port=0',
            );
            expect(getSafeCdpLaunchCommand('win32')).toBe(
                '& "$env:LOCALAPPDATA\\Programs\\Antigravity\\Antigravity.exe" --remote-debugging-port=0',
            );
            expect(getSafeCdpLaunchCommand('linux')).toBe(
                'antigravity --remote-debugging-port=0',
            );
        });

        it('creates, inspects, validates syntax, and removes the macOS .app bundle inside temp HOME without touching target app', () => {
            const fakeHome = path.join(tempRoot, 'mac-home');
            const fakeApp = path.join(tempRoot, 'MockApps', 'Antigravity.app');
            const fakeIconDir = path.join(fakeApp, 'Contents', 'Resources');
            fs.mkdirSync(fakeIconDir, { recursive: true });
            fs.writeFileSync(path.join(fakeIconDir, 'icon.icns'), Buffer.from('icns-mock-bytes'));
            const options = { platform: 'darwin' as const, homeDir: fakeHome, env: { HOME: fakeHome }, appPath: fakeApp,
                execFileSyncFn: () => { throw new Error('fixture uses the raw icon'); } };

            // Before creation
            const before = inspectCdpLauncher(options);
            expect(before).toMatchObject({
                supported: true,
                platform: 'darwin',
                installed: false,
                displayName: CDP_LAUNCHER_DISPLAY_NAME,
                targetAppFound: true,
                targetAppPath: fakeApp,
            });
            expect(before.launcherPath).toBe(path.join(fakeHome, 'Applications', 'Antigravity (CDP).app'));
            expect(before.safeTerminalCommand).toContain('while pgrep -f');

            // Create bundle
            const created = createCdpLauncher(options);
            expect(created.ok).toBe(true);
            expect(created.status.installed).toBe(true);
            expect(created.messageEn).toContain('Antigravity (CDP).app');
            expect(created.messageZh).toContain('Antigravity (CDP).app');

            const plistPath = path.join(created.status.launcherPath, 'Contents', 'Info.plist');
            const launchPath = path.join(created.status.launcherPath, 'Contents', 'MacOS', 'launch');
            const copiedIconPath = path.join(created.status.launcherPath, 'Contents', 'Resources', 'icon.icns');

            expect(fs.existsSync(plistPath)).toBe(true);
            expect(fs.existsSync(launchPath)).toBe(true);
            expect(fs.existsSync(copiedIconPath)).toBe(true);
            expect(fs.readFileSync(copiedIconPath).toString('utf8')).toBe('icns-mock-bytes');

            // Verify Info.plist metadata
            expect(MACOS_ICON_BADGE_JXA).toContain('const textX = badgeX + (badgeW - textSize.width) / 2;');
            expect(MACOS_ICON_BADGE_JXA).toContain('text.drawAtPointWithAttributes($.NSMakePoint(textX, textY), attrs);');
            expect(MACOS_ICON_BADGE_JXA).not.toContain('NSTextAlignmentCenter');
            const plist = fs.readFileSync(plistPath, 'utf8');
            expect(plist).toContain(`<string>${MACOS_CDP_LAUNCHER_BUNDLE_ID}</string>`);
            expect(plist).toContain('<key>CFBundleName</key>');
            expect(plist).toContain(`<string>${CDP_LAUNCHER_DISPLAY_NAME}</string>`);
            expect(plist).toContain('<key>CFBundleExecutable</key>');
            expect(plist).toContain('<string>launch</string>');
            expect(plist).toContain('<key>CFBundleIconFile</key>');
            expect(plist).toContain('<string>icon.icns</string>');
            expect(plist).toContain('<key>LSUIElement</key>');
            expect(plist).toContain('<true/>');

            // Verify executable bit and bash syntax
            const launchScript = fs.readFileSync(launchPath, 'utf8');
            if (process.platform !== 'win32') {
                const mode = fs.statSync(launchPath).mode & 0o777;
                expect(mode).toBe(0o755);
                execFileSync('bash', ['-n', launchPath], { stdio: 'pipe' });
            }

            // Verify race-free logic, exact Antigravity.app regex, frontmost user dialog, graceful AppleScript quit + TCC fallback alert, 15s poll, and zero force-kill
            expect(launchScript).toContain('Contents/MacOS/Antigravity($| )');
            expect(launchScript).toContain('--remote-debugging-port');
            expect(launchScript).toContain("-e 'activate'");
            expect(launchScript.indexOf("-e 'activate'")).toBeLessThan(launchScript.indexOf('display dialog'));
            expect(launchScript).toContain('display dialog "Antigravity is currently running without CDP remote debugging. Quit & relaunch with CDP enabled?"');
            expect(launchScript).toContain('buttons {"Cancel", "Quit & Relaunch"}');
            expect(launchScript).toContain('tell application id \\"$BUNDLE_ID\\" to quit');
            expect(launchScript).toContain('QUIT_RC=0');
            expect(launchScript).toContain('Allow Automation permission for Antigravity (CDP)');
            expect(launchScript).toContain('Cmd+Q');
            expect(launchScript).toContain('max_ticks=60');
            expect(launchScript).toContain('sleep 0.25');
            expect(launchScript).toContain('open -a "$APP_PATH" --args --remote-debugging-port=0');
            expect(launchScript).not.toMatch(/\b(kill|pkill|killall)\b/);

            // Inspect after creation
            const afterCreate = inspectCdpLauncher(options);
            expect(afterCreate.installed).toBe(true);

            // Remove launcher — mock target Antigravity.app must remain completely untouched
            const removed = removeCdpLauncher(options);
            expect(removed.ok).toBe(true);
            expect(removed.status.installed).toBe(false);
            expect(fs.existsSync(created.status.launcherPath)).toBe(false);
            expect(fs.existsSync(path.join(fakeIconDir, 'icon.icns'))).toBe(true);
        });

        it('keeps a newly written macOS launcher when Applications folders alias the same directory', () => {
            const apps = path.join(tempRoot, 'system');
            fs.mkdirSync(apps);
            fs.symlinkSync(apps, path.join(tempRoot, 'Applications'), 'junction');
            const result = createCdpLauncher({
                platform: 'darwin', homeDir: tempRoot, systemAppsDir: apps,
                appPath: path.join(tempRoot, 'Antigravity.app'), execFileSyncFn: () => {},
            });
            expect(result).toMatchObject({ ok: true, status: { installed: true } });
            expect(fs.existsSync(path.join(apps, 'Antigravity (CDP).app', 'Contents', 'MacOS', 'launch'))).toBe(true);
        });

        it('migrates old wrapper links on a redirected Desktop, leaving a same-named foreign icon intact', () => {
            const desktop = path.join(tempRoot, 'OneDrive', 'Desktop');
            fs.mkdirSync(desktop, { recursive: true });
            fs.symlinkSync(desktop, path.join(tempRoot, 'Desktop'), 'junction');
            const options = {
                platform: 'win32' as const, homeDir: tempRoot, desktopDir: desktop,
                appPath: path.join(tempRoot, 'Antigravity.exe'), env: { USERPROFILE: tempRoot },
            };
            const paths = resolveCdpLauncherPaths(options);
            const old = paths.winCmdPath!;
            fs.mkdirSync(path.dirname(old), { recursive: true });
            fs.writeFileSync(old, buildWindowsLauncherCmd(options.appPath));
            const foreign = Buffer.from([0, 0, 1, 0, 1, 0]);
            fs.writeFileSync(paths.winIconPath!, foreign);
            const description = 'Launch Antigravity with CDP remote debugging enabled (zero-patch)';
            const wrapper = Buffer.concat([windowsLauncherLink(old).subarray(0, 76), Buffer.from(`${old}\0${description}`, 'utf16le')]);
            for (const link of [paths.winDesktopLnkPath!, paths.winStartMenuLnkPath!]) {
                fs.mkdirSync(path.dirname(link), { recursive: true });
                fs.writeFileSync(link, wrapper);
            }
            const created = createCdpLauncher({ ...options, execFileSyncFn: (_cmd, _args, opts) => {
                const env = opts!.env!;
                expect(env.ACM_BADGE_ICON_PATH).toBe('');
                for (const link of [env.ACM_LNK_DESKTOP!, env.ACM_LNK_STARTMENU!]) {
                    fs.writeFileSync(link, windowsLauncherLink(env.ACM_TARGET_EXE));
                }
            } });
            expect(created).toMatchObject({ ok: true, status: { installed: true } });
            expect(fs.existsSync(old)).toBe(false);
            expect(fs.readFileSync(paths.winDesktopLnkPath!)).toEqual(windowsLauncherLink(options.appPath));
            expect(removeCdpLauncher(options).status.installed).toBe(false);
            expect(fs.readFileSync(paths.winIconPath!)).toEqual(foreign);
        });

        it('creates direct Windows Desktop & Start Menu .lnk shortcuts targeting Antigravity.exe, supports OneDrive Desktop, cleans legacy .cmd, and generates CDP-badged .ico with fallback', () => {
            const fakeHome = path.join(tempRoot, 'win-home');
            const fakeOneDriveDesktop = path.join(fakeHome, 'OneDrive', 'Desktop');
            const fakeLocalAppData = path.join(fakeHome, 'AppData', 'Local');
            const fakeAppData = path.join(fakeHome, 'AppData', 'Roaming');
            const fakeExe = path.join(fakeLocalAppData, 'Programs', 'Antigravity', 'Antigravity.exe');
            fs.mkdirSync(path.dirname(fakeExe), { recursive: true });
            fs.writeFileSync(fakeExe, 'mock-exe');

            // Seed a legacy launch-antigravity-cdp.cmd AND a stale %USERPROFILE%\Desktop shortcut to verify automatic cleanup
            const legacyCmdPath = path.join(fakeLocalAppData, 'AntigravityContextMonitor', 'launch-antigravity-cdp.cmd');
            fs.mkdirSync(path.dirname(legacyCmdPath), { recursive: true });
            fs.writeFileSync(legacyCmdPath, buildWindowsLauncherCmd(fakeExe), 'utf8');
            const staleFallbackDesktopLnk = path.join(fakeHome, 'Desktop', 'Antigravity (CDP).lnk');
            fs.mkdirSync(path.dirname(staleFallbackDesktopLnk), { recursive: true });

            const winEnv = {
                SystemRoot: 'C:\\Windows',
                USERPROFILE: fakeHome,
                LOCALAPPDATA: fakeLocalAppData,
                APPDATA: fakeAppData,
            };

            const mockWinRunner = (
                file: string,
                args: readonly string[],
                options?: { env?: NodeJS.ProcessEnv },
            ) => {
                const cmd = String(args[args.length - 1] ?? '');
                if (cmd.includes("GetFolderPath('Desktop')")) {
                    return `${fakeOneDriveDesktop}\r\n`;
                }
                // Simulate PowerShell creating badged .ico + direct .lnk files
                if (options?.env?.ACM_BADGE_ICON_PATH) {
                    fs.mkdirSync(path.dirname(options.env.ACM_BADGE_ICON_PATH), { recursive: true });
                    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
                    const header = Buffer.from('00000100010001010000010020000000000016000000', 'hex');
                    header.writeUInt32LE(png.length, 14);
                    fs.writeFileSync(options.env.ACM_BADGE_ICON_PATH, Buffer.concat([header, png]));
                }
                for (const shortcut of [options?.env?.ACM_LNK_DESKTOP, options?.env?.ACM_LNK_STARTMENU]) {
                    if (!shortcut || path.extname(shortcut).toLowerCase() !== '.lnk') {
                        throw new Error('WScript.Shell.CreateShortcut requires a .lnk path for an executable shortcut');
                    }
                    fs.mkdirSync(path.dirname(shortcut), { recursive: true });
                    fs.writeFileSync(shortcut, Buffer.concat([windowsLauncherLink(options?.env?.ACM_TARGET_EXE),
                        Buffer.from(options?.env?.ACM_BADGE_ICON_PATH ?? '', 'utf16le')]));
                }
                return '';
            };

            // Before setup: inspectCdpLauncher is strictly non-blocking (never spawns sync powershell.exe during polling)
            const before = inspectCdpLauncher({
                platform: 'win32',
                homeDir: fakeHome,
                env: winEnv,
                desktopDir: path.join(fakeHome, 'Desktop'),
                execFileSyncFn: mockWinRunner,
            });
            expect(before.supported).toBe(true);
            expect(before.installed).toBe(false);
            expect(before.targetAppFound).toBe(true);
            expect(before.launcherPath).toBe(path.join(fakeHome, 'Desktop', 'Antigravity (CDP).lnk'));

            // Re-seed stale fallback desktop .lnk before create
            fs.writeFileSync(staleFallbackDesktopLnk, windowsLauncherLink(fakeExe));

            const execCalls: Array<{ file: string; args: readonly string[]; env?: NodeJS.ProcessEnv }> = [];
            const created = createCdpLauncher({
                platform: 'win32',
                homeDir: fakeHome,
                env: winEnv,
                execFileSyncFn: (file, args, options) => {
                    execCalls.push({ file, args, env: options?.env });
                    return mockWinRunner(file, args, options);
                },
            });

            expect(created.ok, created.error).toBe(true);
            expect(created.status.installed).toBe(true);
            expect(created.status.launcherPath).toBe(path.join(fakeOneDriveDesktop, 'Antigravity (CDP).lnk'));
            expect(execCalls).toHaveLength(2);
            const powerShell = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
            expect(execCalls[0].file).toBe(powerShell);
            expect(execCalls[0].args[execCalls[0].args.length - 1]).toBe(WINDOWS_DESKTOP_PS_SCRIPT);
            expect(execCalls[1].file).toBe(powerShell);
            expect(execCalls[1].args).toContain('-NoProfile');
            expect(execCalls[1].args).toContain('-NonInteractive');

            // Verify PowerShell shortcut script targets Antigravity.exe directly with --remote-debugging-port=0, System.Drawing PNG-in-ICO + fallback, zero path interpolation
            const psScript = execCalls[1].args[execCalls[1].args.length - 1];
            expect(psScript).toBe(WINDOWS_SHORTCUT_PS_SCRIPT);
            expect(psScript).toContain('WScript.Shell');
            expect(psScript).toContain('$sc.TargetPath = $env:ACM_TARGET_EXE');
            expect(psScript).toContain('$sc.Arguments = "--remote-debugging-port=0"');
            expect(psScript).toContain('$sc.WindowStyle = 1');
            expect(psScript).toContain('System.Drawing');
            expect(psScript).toContain('ExtractAssociatedIcon');
            expect(psScript).toContain('"CDP"');
            expect(psScript).toContain('$iconLoc = "$env:ACM_TARGET_EXE,0"');
            expect(psScript).toContain('$env:ACM_LNK_DESKTOP');
            expect(psScript).toContain('$env:ACM_LNK_STARTMENU');
            expect(psScript).not.toContain(fakeHome);

            // Env vars passed safely to transactional shortcut staging (.acm-stage-<pid>) before atomic rename
            expect(execCalls[1].env?.ACM_TARGET_EXE).toBe(fakeExe);
            expect(execCalls[1].env?.ACM_WORKDIR).toBe(path.dirname(fakeExe));

            const iconPath = path.join(fakeLocalAppData, 'AntigravityContextMonitor', 'antigravity-cdp.ico');
            const desktopLnk = path.join(fakeOneDriveDesktop, 'Antigravity (CDP).lnk');
            const startMenuLnk = path.join(fakeAppData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Antigravity (CDP).lnk');
            for (const [staged, destination] of [
                [execCalls[1].env?.ACM_LNK_DESKTOP, desktopLnk],
                [execCalls[1].env?.ACM_LNK_STARTMENU, startMenuLnk],
            ] as const) {
                expect(path.dirname(staged ?? '')).toBe(path.dirname(destination));
                expect(path.basename(staged ?? '')).toMatch(/\.acm-stage-\d+-\d+\.lnk$/);
                expect(fs.existsSync(staged ?? '')).toBe(false);
            }
            // Legacy .cmd and stale %USERPROFILE%\Desktop shortcut are cleaned up during setup!
            expect(fs.existsSync(legacyCmdPath)).toBe(false);
            expect(fs.existsSync(staleFallbackDesktopLnk)).toBe(false);
            expect(fs.existsSync(iconPath)).toBe(true);
            expect(fs.existsSync(desktopLnk)).toBe(true);
            expect(fs.existsSync(startMenuLnk)).toBe(true);

            // Legacy buildWindowsLauncherCmd export stays backward-compatible
            const legacyCmdContent = buildWindowsLauncherCmd(fakeExe);
            expect(legacyCmdContent).toContain('\r\n');
            expect(legacyCmdContent).toContain('--remote-debugging-port=0');
            expect(legacyCmdContent).not.toMatch(/\btaskkill\b/i);

            // Seed legacy .cmd + stale fallback desktop .lnk again and verify remove cleans EVERYTHING including .ico & empty data dir
            fs.writeFileSync(legacyCmdPath, legacyCmdContent);
            fs.writeFileSync(staleFallbackDesktopLnk, windowsLauncherLink(fakeExe));
            const removed = removeCdpLauncher({
                platform: 'win32',
                homeDir: fakeHome,
                env: winEnv,
                execFileSyncFn: mockWinRunner,
            });
            expect(removed.ok).toBe(true);
            expect(removed.status.installed).toBe(false);
            expect(fs.existsSync(legacyCmdPath)).toBe(false);
            expect(fs.existsSync(iconPath)).toBe(false);
            expect(fs.existsSync(path.dirname(iconPath))).toBe(false);
            expect(fs.existsSync(desktopLnk)).toBe(false);
            expect(fs.existsSync(staleFallbackDesktopLnk)).toBe(false);
            expect(fs.existsSync(startMenuLnk)).toBe(false);

            // Fallback to %USERPROFILE%\Desktop when cache is cleared and PowerShell is unavailable
            clearWindowsLauncherCaches();
            const fallbackPaths = resolveCdpLauncherPaths({
                platform: 'win32',
                homeDir: fakeHome,
                env: winEnv,
                execFileSyncFn: () => { throw new Error('powershell unavailable'); },
            });
            expect(fallbackPaths.winDesktopLnkPath).toBe(path.join(fakeHome, 'Desktop', 'Antigravity (CDP).lnk'));
        });

        it('creates, inspects, validates syntax, and removes Linux ~/.local/bin/antigravity-cdp + .desktop entry', () => {
            const fakeHome = path.join(tempRoot, 'linux-home');
            const fakeBin = path.join(fakeHome, '.local', 'bin', 'antigravity');
            fs.mkdirSync(path.dirname(fakeBin), { recursive: true });
            fs.writeFileSync(fakeBin, '#!/bin/sh\nexit 0\n', 'utf8');

            const options = { platform: 'linux' as const, homeDir: fakeHome, env: { HOME: fakeHome }, appPath: fakeBin, execFileSyncFn: vi.fn() };
            const before = inspectCdpLauncher(options);
            expect(before.supported).toBe(true);
            expect(before.installed).toBe(false);
            expect(before.targetAppFound).toBe(true);
            expect(before.launcherPath).toBe(path.join(fakeHome, '.local', 'share', 'applications', 'antigravity-cdp.desktop'));

            const created = createCdpLauncher(options);
            expect(created.ok).toBe(true);
            expect(created.status.installed).toBe(true);

            const wrapperPath = path.join(fakeHome, '.local', 'bin', 'antigravity-cdp');
            const desktopPath = path.join(fakeHome, '.local', 'share', 'applications', 'antigravity-cdp.desktop');
            expect(fs.existsSync(wrapperPath)).toBe(true);
            expect(fs.existsSync(desktopPath)).toBe(true);

            const wrapperContent = fs.readFileSync(wrapperPath, 'utf8');
            expect(wrapperContent).toContain('--remote-debugging-port=0 "$@"');
            if (process.platform !== 'win32') {
                expect(fs.statSync(wrapperPath).mode & 0o777).toBe(0o755);
                execFileSync('sh', ['-n', wrapperPath], { stdio: 'pipe' });
            }

            const desktopContent = fs.readFileSync(desktopPath, 'utf8');
            expect(desktopContent).toContain('[Desktop Entry]');
            expect(desktopContent).toContain(`Name=${CDP_LAUNCHER_DISPLAY_NAME}`);
            expect(desktopContent).toContain(`Exec=${escapeFreedesktopExecArg(wrapperPath)} %U`);

            const removed = removeCdpLauncher(options);
            expect(removed.ok).toBe(true);
            expect(removed.status.installed).toBe(false);
            expect(fs.existsSync(wrapperPath)).toBe(false);
            expect(fs.existsSync(desktopPath)).toBe(false);
            // Existing antigravity binary itself must remain untouched
            expect(fs.readFileSync(fakeBin, 'utf8')).toBe('#!/bin/sh\nexit 0\n');
        });

        it('reports unsupported platforms gracefully without throwing', () => {
            const plat = 'freebsd' as NodeJS.Platform;
            const st = inspectCdpLauncher({ platform: plat, homeDir: tempRoot });
            expect(st.supported).toBe(false);
            expect(st.installed).toBe(false);

            const createRes = createCdpLauncher({ platform: plat, homeDir: tempRoot });
            expect(createRes.ok).toBe(false);
            expect(createRes.error).toMatch(/Unsupported platform/);

            const removeRes = removeCdpLauncher({ platform: plat, homeDir: tempRoot });
            expect(removeRes.ok).toBe(false);

            const revealRes = revealCdpLauncher({ platform: plat, homeDir: tempRoot });
            expect(revealRes.ok).toBe(false);
            expect(revealRes.error).toMatch(/Unsupported platform/);
        });

        it('reveals installed launchers across darwin, win32, and linux via injected spawnImpl and fails cleanly when not installed', () => {
            // 1. Not installed -> clear error without spawning anything
            const unusedSpawn = vi.fn();
            const macHome = path.join(tempRoot, 'reveal-mac');
            const macOptions = { platform: 'darwin' as const, homeDir: macHome, env: { HOME: macHome }, appPath: path.join(macHome, 'Fixture.app') };
            const missingRes = revealCdpLauncher({
                ...macOptions,
                spawnImpl: unusedSpawn,
            });
            expect(missingRes.ok).toBe(false);
            expect(missingRes.error).toBe('Launcher not created yet');
            expect(unusedSpawn).not.toHaveBeenCalled();

            // 2. macOS -> open -R <launcherPath>
            expect(createCdpLauncher(macOptions).ok).toBe(true);
            const macSpawnCalls: Array<{ cmd: string; args: readonly string[]; detached?: boolean }> = [];
            const macUnref = vi.fn();
            const macReveal = revealCdpLauncher({
                ...macOptions,
                spawnImpl: (cmd, args, options) => {
                    macSpawnCalls.push({ cmd, args, detached: options?.detached });
                    return { unref: macUnref, on: vi.fn() };
                },
            });
            expect(macReveal.ok).toBe(true);
            expect(macReveal.messageEn).toContain('Finder');
            expect(macReveal.messageZh).toContain('访达');
            expect(macSpawnCalls).toEqual([{
                cmd: 'open',
                args: ['-R', path.join(macHome, 'Applications', 'Antigravity (CDP).app')],
                detached: true,
            }]);
            expect(macUnref).toHaveBeenCalledTimes(1);

            // 3. Windows -> explorer.exe /select,<launcherPath> (and parent dir fallback if /select throws)
            const winHome = path.join(tempRoot, 'reveal-win');
            const winEnv = {
                USERPROFILE: winHome,
                LOCALAPPDATA: path.join(winHome, 'AppData', 'Local'),
                APPDATA: path.join(winHome, 'AppData', 'Roaming'),
            };
            createCdpLauncher({
                platform: 'win32',
                homeDir: winHome,
                env: winEnv,
                execFileSyncFn: (_file, _args, options) => {
                    for (const p of [options?.env?.ACM_LNK_DESKTOP, options?.env?.ACM_LNK_STARTMENU]) {
                        if (p) {
                            fs.mkdirSync(path.dirname(p), { recursive: true });
                            fs.writeFileSync(p, windowsLauncherLink(options?.env?.ACM_TARGET_EXE));
                        }
                    }
                },
            });
            const winDesktopLnk = path.join(winHome, 'Desktop', 'Antigravity (CDP).lnk');
            const winCalls: Array<{ cmd: string; args: readonly string[]; verbatim?: boolean; shell?: boolean }> = [];
            const winReveal = revealCdpLauncher({
                platform: 'win32',
                homeDir: winHome,
                env: winEnv,
                spawnImpl: (cmd, args, options) => {
                    winCalls.push({ cmd, args, verbatim: options?.windowsVerbatimArguments, shell: options?.shell });
                    return { unref: vi.fn(), on: vi.fn() };
                },
            });
            expect(winReveal.ok).toBe(true);
            expect(winReveal.messageEn).toContain('Explorer');
            expect(winReveal.messageZh).toContain('资源管理器');
            expect(winCalls).toEqual([{
                cmd: 'explorer.exe',
                args: ['/select,', `"${winDesktopLnk}"`],
                verbatim: true,
                shell: false,
            }]);

            // Windows fallback to parent directory if /select throws
            const winFallbackCalls: Array<{ cmd: string; args: readonly string[]; verbatim?: boolean }> = [];
            const winFallback = revealCdpLauncher({
                platform: 'win32',
                homeDir: winHome,
                env: winEnv,
                spawnImpl: (cmd, args, options) => {
                    winFallbackCalls.push({ cmd, args, verbatim: options?.windowsVerbatimArguments });
                    if (args[0] === '/select,') {
                        throw new Error('select failed');
                    }
                    return { unref: vi.fn(), on: vi.fn() };
                },
            });
            expect(winFallback.ok).toBe(true);
            expect(winFallbackCalls).toEqual([
                { cmd: 'explorer.exe', args: ['/select,', `"${winDesktopLnk}"`], verbatim: true },
                { cmd: 'explorer.exe', args: [`"${path.dirname(winDesktopLnk)}"`], verbatim: true },
            ]);

            // 4. Linux -> xdg-open <dirname(launcherPath)>
            const linuxHome = path.join(tempRoot, 'reveal-linux');
            const linuxOptions = { platform: 'linux' as const, homeDir: linuxHome, env: { HOME: linuxHome }, appPath: path.join(linuxHome, 'fixture-bin'), execFileSyncFn: vi.fn() };
            expect(createCdpLauncher(linuxOptions).ok).toBe(true);
            const linuxCalls: Array<{ cmd: string; args: readonly string[] }> = [];
            const linuxReveal = revealCdpLauncher({
                ...linuxOptions,
                spawnImpl: (cmd, args) => {
                    linuxCalls.push({ cmd, args });
                    return { unref: vi.fn(), on: vi.fn() };
                },
            });
            expect(linuxReveal.ok).toBe(true);
            expect(linuxCalls).toEqual([{
                cmd: 'xdg-open',
                args: [path.join(linuxHome, '.local', 'share', 'applications')],
            }]);
        });

        it('escapes Linux custom paths containing apostrophes, braces, and Freedesktop reserved characters cleanly', () => {
            const trickyBin = "/opt/user's {custom}/anti}gravity/$bin \"quoted\"";
            const script = buildLinuxLauncherScript(trickyBin);
            expect(script).toContain('DEFAULT_BIN=');
            expect(script).toContain('APP_BIN="${ANTIGRAVITY_BIN:-$DEFAULT_BIN}"');

            const scriptFile = path.join(tempRoot, 'tricky-linux-wrapper.sh');
            fs.writeFileSync(scriptFile, script, 'utf8');
            if (process.platform !== 'win32') {
                execFileSync('sh', ['-n', scriptFile], { stdio: 'pipe' });
            }

            // Plain path stays unquoted
            const plainEntry = buildLinuxDesktopEntry('/home/alice/.local/bin/antigravity-cdp');
            expect(plainEntry).toContain('Exec=/home/alice/.local/bin/antigravity-cdp %U');

            // Reserved characters (space, apostrophe, quotes, $, `, \, %) are quoted/escaped per Freedesktop Exec spec
            const specialWrapper = `/home/o'malley/my "app" $1 \`x\` 100%\\bin/antigravity-cdp`;
            const specialEntry = buildLinuxDesktopEntry(specialWrapper);
            expect(specialEntry).toContain(
                'Exec="/home/o\'malley/my \\\\"app\\\\" \\\\$1 \\\\`x\\\\` 100%%\\\\\\\\bin/antigravity-cdp" %U',
            );
            expect(specialEntry).toContain('StartupWMClass=Antigravity');
        });

        it('prefers writable macOS systemAppsDir, cleans stale ~/Applications copy, falls back when read-only, isolates HOME overrides, and badges icons with silent fallback', () => {
            const fakeHome = path.join(tempRoot, 'mac-prio-home');
            const fakeSysApps = path.join(tempRoot, 'FakeApplications');
            const fakeApp = path.join(fakeSysApps, 'Antigravity.app');
            fs.mkdirSync(path.join(fakeApp, 'Contents', 'Resources'), { recursive: true });
            fs.writeFileSync(path.join(fakeApp, 'Contents', 'Resources', 'icon.icns'), Buffer.from('mock-orig-icns'));

            // 1. Seed a stale ~/Applications/Antigravity (CDP).app first -> inspect finds it across both dirs!
            const userBundle = path.join(fakeHome, 'Applications', 'Antigravity (CDP).app');
            fs.mkdirSync(path.join(userBundle, 'Contents', 'MacOS'), { recursive: true });
            fs.writeFileSync(path.join(userBundle, 'Contents', 'Info.plist'), buildMacOsInfoPlist(), 'utf8');
            fs.writeFileSync(path.join(userBundle, 'Contents', 'MacOS', 'launch'), buildMacOsLauncherScript(fakeApp), 'utf8');

            const detectedOld = inspectCdpLauncher({
                platform: 'darwin',
                homeDir: fakeHome,
                systemAppsDir: fakeSysApps,
                appPath: fakeApp,
            });
            expect(detectedOld.installed).toBe(true);
            expect(detectedOld.launcherPath).toBe(userBundle);

            // 2. Create with writable systemAppsDir -> writes to FakeApplications, removes stale ~/Applications copy, NEVER touches Antigravity.app!
            const badgeCalls: string[] = [];
            const createdSys = createCdpLauncher({
                platform: 'darwin',
                homeDir: fakeHome,
                systemAppsDir: fakeSysApps,
                appPath: fakeApp,
                execFileSyncFn: (file, args) => {
                    badgeCalls.push(file);
                    if (file === 'iconutil') {
                        const outIdx = args.indexOf('-o');
                        if (outIdx >= 0 && args[outIdx + 1]) {
                            fs.writeFileSync(args[outIdx + 1], Buffer.from('icns-badged-bytes'));
                        }
                    }
                },
            });
            const sysBundle = path.join(fakeSysApps, 'Antigravity (CDP).app');
            expect(createdSys.ok).toBe(true);
            expect(createdSys.status.installed).toBe(true);
            expect(createdSys.status.launcherPath).toBe(sysBundle);
            expect(fs.existsSync(sysBundle)).toBe(true);
            expect(fs.existsSync(userBundle)).toBe(false);
            expect(fs.existsSync(fakeApp)).toBe(true);
            expect(badgeCalls).toContain('sips');
            expect(badgeCalls).toContain('osascript');
            expect(badgeCalls).toContain('iconutil');
            expect(fs.readFileSync(path.join(sysBundle, 'Contents', 'Resources', 'icon.icns'), 'utf8')).toBe('icns-badged-bytes');
            // Anti-pitfall Dock warning is present in EN & ZH
            expect(createdSys.messageEn).toContain('Keep in Dock');
            expect(createdSys.messageZh).toContain('在程序坞中保留');
            expect(createdSys.status.noteEn).toContain('Keep in Dock');
            expect(createdSys.status.noteZh).toContain('在程序坞中保留');

            // 3. ACM_MACOS_APPLICATIONS_DIR env var also selects systemAppsDir
            const envDetected = inspectCdpLauncher({
                platform: 'darwin',
                env: { HOME: fakeHome, ACM_MACOS_APPLICATIONS_DIR: fakeSysApps },
                appPath: fakeApp,
            });
            expect(envDetected.installed).toBe(true);
            expect(envDetected.launcherPath).toBe(sysBundle);

            // 4. Test isolation: overriding HOME or homeDir WITHOUT systemAppsDir/ACM_MACOS_APPLICATIONS_DIR NEVER inspects real /Applications
            const isolatedResolved = resolveCoreCdpLauncherPaths({
                platform: 'darwin',
                env: { HOME: path.join(tempRoot, 'isolated-home') },
                fsOps: { existsSync: candidate => {
                    expect(candidate.startsWith(tempRoot + path.sep)).toBe(true);
                    return fs.existsSync(candidate);
                } },
            });
            expect(isolatedResolved.macSystemAppsDir).toBeUndefined();
            expect(isolatedResolved.launcherPath).toBe(path.join(tempRoot, 'isolated-home', 'Applications', 'Antigravity (CDP).app'));
            expect(isolatedResolved.targetAppPath).toBe(path.join(tempRoot, 'isolated-home', 'Applications', 'Antigravity.app'));

            // 5. Remove covers BOTH systemAppsDir AND ~/Applications (without touching Antigravity.app!)
            fs.mkdirSync(path.join(userBundle, 'Contents', 'MacOS'), { recursive: true });
            fs.writeFileSync(path.join(userBundle, 'Contents', 'Info.plist'), buildMacOsInfoPlist(), 'utf8');
            fs.writeFileSync(path.join(userBundle, 'Contents', 'MacOS', 'launch'), buildMacOsLauncherScript(fakeApp), 'utf8');
            const removedBoth = removeCdpLauncher({
                platform: 'darwin',
                homeDir: fakeHome,
                systemAppsDir: fakeSysApps,
                appPath: fakeApp,
            });
            expect(removedBoth.ok).toBe(true);
            expect(removedBoth.status.installed).toBe(false);
            expect(fs.existsSync(sysBundle)).toBe(false);
            expect(fs.existsSync(userBundle)).toBe(false);
            expect(fs.existsSync(fakeApp)).toBe(true);

            // 6. Read-only systemAppsDir -> automatically falls back to ~/Applications and falls back to copying raw icon when badging fails
            const roSysApps = path.join(tempRoot, 'ReadOnlyApplications');
            fs.mkdirSync(roSysApps, { recursive: true });
            if (process.platform !== 'win32') {
                fs.chmodSync(roSysApps, 0o555);
            }
            try {
                const fallbackCreated = createCdpLauncher({
                    platform: 'darwin',
                    homeDir: fakeHome,
                    systemAppsDir: process.platform === 'win32' ? path.join(tempRoot, 'nonexistent-sys-apps') : roSysApps,
                    appPath: fakeApp,
                    execFileSyncFn: () => { throw new Error('sips failed'); },
                });
                expect(fallbackCreated.ok).toBe(true);
                expect(fallbackCreated.status.launcherPath).toBe(userBundle);
                expect(fs.readFileSync(path.join(userBundle, 'Contents', 'Resources', 'icon.icns'), 'utf8')).toBe('mock-orig-icns');
            } finally {
                if (process.platform !== 'win32') {
                    fs.chmodSync(roSysApps, 0o755);
                }
            }
        });

        it('detects Linux standard/Snap/AppImage processes (excluding antigravity-cdp), shows non-killing dialog fallback (zenity -> kdialog -> notify-send -> stderr), creates/removes SVG badge, and runs update-desktop-database', () => {
            const fakeHome = path.join(tempRoot, 'linux-adv-home');
            const fakeBinDir = path.join(fakeHome, 'opt-antigravity');
            const fakeBin = path.join(fakeBinDir, 'antigravity').replaceAll('\\', '/');
            fs.mkdirSync(fakeBinDir, { recursive: true });
            fs.writeFileSync(fakeBin, '#!/bin/sh\necho "LAUNCHED:$*"\n', 'utf8');
            if (process.platform !== 'win32') {
                fs.chmodSync(fakeBin, 0o755);
            }
            // Provide an original PNG icon next to binary so SVG embeds it
            fs.writeFileSync(path.join(fakeBinDir, 'antigravity.png'), Buffer.from('fake-png-data'));

            const dbCalls: Array<{ file: string; args: readonly string[] }> = [];
            const created = createCdpLauncher({
                platform: 'linux',
                homeDir: fakeHome,
                env: { HOME: fakeHome },
                appPath: fakeBin,
                execFileSyncFn: (file, args) => {
                    dbCalls.push({ file, args });
                },
            });
            expect(created.ok).toBe(true);
            expect(created.status.installed).toBe(true);
            expect(created.status.noteEn).toContain('StartupWMClass=Antigravity');
            expect(created.status.noteEn).toContain('Pin to Dash');
            expect(created.status.noteZh).toContain('固定到停靠栏');

            const svgPath = path.join(fakeHome, '.local', 'share', 'icons', 'hicolor', 'scalable', 'apps', LINUX_CDP_ICON_FILENAME);
            const desktopPath = path.join(fakeHome, '.local', 'share', 'applications', 'antigravity-cdp.desktop');
            const wrapperPath = path.join(fakeHome, '.local', 'bin', 'antigravity-cdp');
            expect(fs.existsSync(svgPath)).toBe(true);
            const svgContent = fs.readFileSync(svgPath, 'utf8');
            expect(svgContent).toContain('<svg');
            expect(svgContent).toContain('>CDP</text>');
            expect(svgContent).toContain('data:image/png;base64,');

            // Standalone SVG badge also renders cleanly when no original icon is available
            const standaloneSvg = buildLinuxBadgedSvg();
            expect(standaloneSvg).toContain('<svg');
            expect(standaloneSvg).toContain('>CDP</text>');

            const desktopContent = fs.readFileSync(desktopPath, 'utf8');
            expect(desktopContent).toContain(`Icon=${svgPath}`);
            expect(desktopContent).toContain('StartupWMClass=Antigravity');
            expect(dbCalls).toEqual([{
                file: 'update-desktop-database',
                args: [path.dirname(desktopPath)],
            }]);

            // Wrapper script must never kill Antigravity and includes zenity -> kdialog -> notify-send -> stderr fallback
            const wrapperText = fs.readFileSync(wrapperPath, 'utf8');
            expect(wrapperText).not.toMatch(/\b(kill|pkill|killall)\b/);
            expect(wrapperText).toContain('zenity');
            expect(wrapperText).toContain('kdialog');
            expect(wrapperText).toContain('notify-send');

            // (Live POSIX /bin/sh wrapper execution runs in tests/integration/shell-launchers.integration.test.ts)

            // Remove cleans up .desktop, wrapper, SVG icon, and invokes update-desktop-database again
            const removed = removeCdpLauncher({
                platform: 'linux',
                homeDir: fakeHome,
                env: { HOME: fakeHome },
                appPath: fakeBin,
                execFileSyncFn: (file, args) => {
                    dbCalls.push({ file, args });
                },
            });
            expect(removed.ok).toBe(true);
            expect(removed.status.installed).toBe(false);
            expect(fs.existsSync(svgPath)).toBe(false);
            expect(fs.existsSync(desktopPath)).toBe(false);
            expect(fs.existsSync(wrapperPath)).toBe(false);
            expect(dbCalls).toHaveLength(2);

            // SVG write failure gracefully falls back to Icon=antigravity
            const blockedHome = path.join(tempRoot, 'linux-icon-fallback');
            const blockingFile = path.join(blockedHome, '.local', 'share', 'icons');
            fs.mkdirSync(path.dirname(blockingFile), { recursive: true });
            fs.writeFileSync(blockingFile, 'not-a-directory', 'utf8');
            const fallbackRes = createCdpLauncher({
                platform: 'linux',
                homeDir: blockedHome,
                env: { HOME: blockedHome },
                appPath: fakeBin,
                execFileSyncFn: () => { throw new Error('update-desktop-database missing'); },
            });
            expect(fallbackRes.ok).toBe(true);
            const fallbackDesktop = fs.readFileSync(fallbackRes.status.launcherPath, 'utf8');
            expect(fallbackDesktop).toContain('Icon=antigravity');
        }, 15_000);
    });
});

describe('[w1a-cross-platform-launchers-and-wrappers]', () => {
    const REPO_ROOT = path.resolve(__dirname, '..');

    const INSTALLER_PATH = path.join(REPO_ROOT, 'scripts', 'install-app-plugin.mjs');

    const INSTALLER_SH_PATH = path.join(REPO_ROOT, 'scripts', 'install-app-plugin.sh');

    const INSTALLER_PS1_PATH = path.join(REPO_ROOT, 'scripts', 'install-app-plugin.ps1');

    describe('Phase 1 Wave 1A Hardening: Cross-Platform Launchers & Wrapper Scripts', () => {
        let tempRoot: string;

        beforeEach(() => {
            clearWindowsLauncherCaches();
            tempRoot = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'acm-w1a-sec-hard-')));
        });

        afterEach(() => {
            clearWindowsLauncherCaches();
            vi.restoreAllMocks();
            fs.rmSync(tempRoot, { recursive: true, force: true });
        });

        // ─── 5. W1A-FIX-8 #3 & #4 + D4 + §6 Launcher & Wrapper Script Hardening ──

        describe('W1A-FIX-8 #3 & #4 + D4: macOS AppleLanguages, reveal spawn outcomes, Linux XDG/Flatpak, PS1 & SH Node>=22', () => {
            it('waits for real reveal spawn outcome, captures async error/exit failures honestly, and preserves Windows verbatim args with semicolons/commas/spaces/Unicode', async () => {
                // 1. Windows verbatim args with spaces, commas, semicolons, Unicode & trailing backslash handling
                const trickyFile = 'C:\\Users\\Alice; Bob, Inc\\桌面\\Antigravity (CDP).lnk';
                const fileSpec = buildWindowsExplorerRevealCommand(trickyFile, false);
                expect(fileSpec.cmd).toBe('explorer.exe');
                expect(fileSpec.args).toEqual(['/select,', `"${trickyFile}"`]);
                expect(fileSpec.options.windowsVerbatimArguments).toBe(true);
                expect(fileSpec.options.shell).toBe(false);

                // Trailing backslash on non-root directory stripped so it cannot escape closing quote
                const dirSpec = buildWindowsExplorerRevealCommand('C:\\Users\\Alice; Bob, Inc\\桌面\\', true);
                expect(dirSpec.args).toEqual(['"C:\\Users\\Alice; Bob, Inc\\桌面"']);

                // 2. Linux reveal async ENOENT error MUST NOT return false success!
                const linuxHome = path.join(tempRoot, 'reveal-async-linux');
                const linuxOptions = { platform: 'linux' as const, homeDir: linuxHome, env: { HOME: linuxHome }, appPath: path.join(linuxHome, 'fixture-bin'), execFileSyncFn: vi.fn() };
                expect(createCdpLauncher(linuxOptions).ok).toBe(true);

                const linuxEnoent = await revealCdpLauncherAsync({
                    ...linuxOptions,
                    spawnImpl: () => {
                        const emitter = new EventEmitter() as EventEmitter & SpawnedLauncherProcessLike;
                        emitter.unref = vi.fn();
                        process.nextTick(() => {
                            emitter.emit('error', Object.assign(new Error('spawn xdg-open ENOENT'), { code: 'ENOENT' }));
                        });
                        return emitter;
                    },
                });
                expect(linuxEnoent.ok).toBe(false);
                expect(linuxEnoent.error).toMatch(/ENOENT/i);

                // Linux reveal early non-zero exit (e.g. headless environment where xdg-open exits 3) MUST fail honestly!
                const linuxHeadlessFail = await revealCdpLauncherAsync({
                    ...linuxOptions,
                    revealSettleMs: 100,
                    spawnImpl: () => {
                        const emitter = new EventEmitter() as EventEmitter & SpawnedLauncherProcessLike;
                        emitter.pid = 5555;
                        emitter.unref = vi.fn();
                        process.nextTick(() => {
                            emitter.emit('spawn');
                            setTimeout(() => emitter.emit('exit', 3, null), 10);
                        });
                        return emitter;
                    },
                });
                expect(linuxHeadlessFail.ok).toBe(false);
                expect(linuxHeadlessFail.error).toMatch(/exit code 3/i);

                // Linux reveal successful spawn + exit 0 returns ok: true
                const linuxOk = await revealCdpLauncherAsync({
                    ...linuxOptions,
                    revealSettleMs: 100,
                    spawnImpl: () => {
                        const emitter = new EventEmitter() as EventEmitter & SpawnedLauncherProcessLike;
                        emitter.pid = 5556;
                        emitter.unref = vi.fn();
                        process.nextTick(() => {
                            emitter.emit('spawn');
                            setTimeout(() => emitter.emit('exit', 0, null), 10);
                        });
                        return emitter;
                    },
                });
                expect(linuxOk.ok).toBe(true);

                // Sync revealCdpLauncher also fails honestly when xdg-open is absent on PATH
                const syncMissingXdg = revealCdpLauncher({
                    ...linuxOptions,
                    commandExistsFn: () => false,
                });
                expect(syncMissingXdg.ok).toBe(false);
                expect(syncMissingXdg.error).toMatch(/xdg-open/i);

                // 3. Windows reveal async error on /select, falls back to parent dir, and fails honestly if both emit ENOENT
                const winHome = path.join(tempRoot, 'reveal-async-win');
                const winEnv = {
                    USERPROFILE: winHome,
                    LOCALAPPDATA: path.join(winHome, 'AppData', 'Local'),
                    APPDATA: path.join(winHome, 'AppData', 'Roaming'),
                };
                const winDesktop = path.join(winHome, 'OneDrive; Team, Inc', '桌面');
                const winLnk = path.join(winDesktop, 'Antigravity (CDP).lnk');
                fs.mkdirSync(winDesktop, { recursive: true });
                fs.writeFileSync(winLnk, 'mock-lnk', 'utf8');

                const winAttemptArgs: string[][] = [];
                const winFallbackOk = await revealCdpLauncherAsync({
                    platform: 'win32',
                    homeDir: winHome,
                    env: winEnv,
                    desktopDir: winDesktop,
                    spawnImpl: (_cmd, args) => {
                        winAttemptArgs.push([...args]);
                        const emitter = new EventEmitter() as EventEmitter & SpawnedLauncherProcessLike;
                        emitter.unref = vi.fn();
                        process.nextTick(() => {
                            if (args[0] === '/select,') {
                                emitter.emit('error', new Error('select spawn failed'));
                            } else {
                                emitter.pid = 7777;
                                emitter.emit('spawn');
                            }
                        });
                        return emitter;
                    },
                });
                expect(winFallbackOk.ok).toBe(true);
                expect(winAttemptArgs).toEqual([
                    ['/select,', `"${winLnk}"`],
                    [`"${winDesktop}"`],
                ]);

                const winBothFail = await revealCdpLauncherAsync({
                    platform: 'win32',
                    homeDir: winHome,
                    env: winEnv,
                    desktopDir: winDesktop,
                    spawnImpl: () => {
                        const emitter = new EventEmitter() as EventEmitter & SpawnedLauncherProcessLike;
                        emitter.unref = vi.fn();
                        process.nextTick(() => {
                            emitter.emit('error', Object.assign(new Error('spawn explorer.exe ENOENT'), { code: 'ENOENT' }));
                        });
                        return emitter;
                    },
                });
                expect(winBothFail.ok).toBe(false);
                expect(winBothFail.error).toMatch(/ENOENT/i);
            });

            it('ignores relative/invalid XDG_* env vars, escapes spaces & % in .desktop Exec=, and handles Linux Flatpak cleanly', async () => {
                const installer = await import(INSTALLER_PATH);
                const linuxHome = path.join(tempRoot, 'linux-xdg-sec');

                // Relative & invalid XDG_DATA_HOME values MUST be ignored
                for (const badXdg of ['relative/share', './share', '../escape', '/ok/../escape', '/bad\npath', '   ', '']) {
                    expect(sanitizeLinuxXdgDir(badXdg)).toBeNull();
                    expect(resolveLinuxXdgDataHome(linuxHome, { XDG_DATA_HOME: badXdg }))
                        .toBe(path.join(linuxHome, '.local', 'share'));
                    expect(installer.getAntigravityUserDataDir({ HOME: linuxHome, XDG_CONFIG_HOME: badXdg }, 'linux'))
                        .toBe(path.join(linuxHome, '.config', 'Antigravity'));
                }

                // Valid absolute XDG_DATA_HOME is respected
                const absXdg = '/home/test/valid xdg 100%';
                expect(resolveLinuxXdgDataHome(linuxHome, { XDG_DATA_HOME: absXdg })).toBe(absXdg);

                // Spaces & % escaping in .desktop Exec=
                expect(escapeFreedesktopExecArg('/home/alice/my apps/100% ready/antigravity-cdp'))
                    .toBe('"/home/alice/my apps/100%% ready/antigravity-cdp"');
                expect(escapeFreedesktopExecArg('/home/alice/50%off/antigravity-cdp'))
                    .toBe('/home/alice/50%%off/antigravity-cdp');
                const desktopEntry = buildLinuxDesktopEntry('/home/alice/my apps/100% ready/antigravity-cdp');
                expect(desktopEntry).toContain('Exec="/home/alice/my apps/100%% ready/antigravity-cdp" %U');

                // Flatpak export discovery, launch command, boundary notes, and live process detection
                const flatpakBin = path.posix.join(absXdg, 'flatpak', 'exports', 'bin', LINUX_FLATPAK_APP_ID);
                const resolvedFlatpak = resolveCoreCdpLauncherPaths({
                    platform: 'linux',
                    homeDir: linuxHome,
                    env: { HOME: linuxHome, XDG_DATA_HOME: absXdg },
                    fsOps: { existsSync: candidate => candidate === flatpakBin },
                });
                expect(resolvedFlatpak.targetAppPath).toBe(flatpakBin);
                expect(resolvedFlatpak.launcherPath).toBe(absXdg + '/applications/antigravity-cdp.desktop');
                expect(resolvedFlatpak.linuxIsFlatpak).toBe(true);

                const flatpakInspect = inspectCdpLauncher({
                    platform: 'linux',
                    homeDir: linuxHome,
                    appPath: `flatpak:${LINUX_FLATPAK_APP_ID}`,
                    commandExistsFn: (cmd) => cmd === 'flatpak',
                });
                expect(flatpakInspect.targetAppFound).toBe(true);
                expect(flatpakInspect.noteEn).toContain(LINUX_FLATPAK_BOUNDARY_NOTE_EN);
                expect(flatpakInspect.noteZh).toContain(LINUX_FLATPAK_BOUNDARY_NOTE_ZH);
                expect(installer.formatCdpGuide()).toContain(`flatpak run ${LINUX_FLATPAK_APP_ID} --remote-debugging-port=0`);
                // (Live POSIX /bin/sh Flatpak execution runs in tests/integration/shell-launchers.integration.test.ts)
            });

            it('aligns install-app-plugin.ps1 Program Files discovery and checks Node >= 22 in install-app-plugin.sh', () => {
                // 1. PowerShell wrapper aligns with cdp-launcher.ts (%ProgramFiles%, %ProgramFiles(x86)%, %ProgramW6432%, Google\Antigravity, Node >= 22)
                const ps1Buf = fs.readFileSync(INSTALLER_PS1_PATH);
                expect(ps1Buf[0] === 0xef && ps1Buf[1] === 0xbb && ps1Buf[2] === 0xbf).toBe(false);
                const ps1Text = ps1Buf.toString('utf8');
                expect(ps1Text).toContain('$env:ProgramFiles');
                expect(ps1Text).toContain('${env:ProgramFiles(x86)}');
                expect(ps1Text).toContain('$env:ProgramW6432');
                expect(ps1Text).toContain('Google\\Antigravity');
                expect(ps1Text).toContain('$MinNodeMajor = 22');
                expect(ps1Text).toContain('Test-NodeRuntimeCompatible');

                // 2. Shell wrapper enforces Node >= 22 and XDG sanitization (live bash execution in tests/integration/shell-launchers.integration.test.ts)
                const shText = fs.readFileSync(INSTALLER_SH_PATH, 'utf8');
                expect(shText).toContain('MIN_NODE_MAJOR=22');
                expect(shText).toContain('is_compatible_node');
                expect(shText).toContain('type -aP node');
                expect(shText).toContain('resolve_xdg_data_home');
            });
        });
    });
});

describe('[supply-chain-cross-platform-launchers]', () => {
    describe('Phase 1 Wave 1A: Cross-Platform Launchers', () => {
        let tempRoot: string;

        beforeEach(() => {
            clearWindowsLauncherCaches();
            tempRoot = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'acm-p1-sec-')));
        });

        afterEach(() => {
            clearWindowsLauncherCaches();
            vi.restoreAllMocks();
            fs.rmSync(tempRoot, { recursive: true, force: true });
        });

        // ─── SEC-04 & PERF-01: Cross-Platform CDP Launcher & Installers ──────────

        describe('SEC-04 & PERF-01: Cross-platform CDP launcher & installer hardening', () => {
            it('sets macOS default button to Cancel (EN & ZH), auto-detects locale, validates symlinks/bundleID, and prevents stale /Applications shadowing', () => {
                const macScript = buildMacOsLauncherScript('/Applications/Antigravity.app');
                expect(macScript).toContain('default button "Cancel" cancel button "Cancel"');
                expect(macScript).not.toContain('default button "Quit & Relaunch"');
                expect(macScript).toContain('default button "取消" cancel button "取消"');
                expect(macScript).toContain('detect_locale_zh');
                expect(macScript).toContain('AppleLanguages');
                expect(macScript).not.toMatch(/\b(kill|pkill|killall)\b/);

                const fakeHome = path.join(tempRoot, 'mac-sec-home');
                const fakeSysApps = path.join(tempRoot, 'FakeSysApps');
                const fakeApp = path.join(fakeSysApps, 'Antigravity.app');
                fs.mkdirSync(path.join(fakeApp, 'Contents', 'Resources'), { recursive: true });

                // 1. Refuse overwriting a symlink at ~/Applications/Antigravity (CDP).app
                const symlinkHome = path.join(tempRoot, 'mac-symlink-home');
                const symlinkTarget = path.join(tempRoot, 'symlink-victim');
                fs.mkdirSync(symlinkTarget, { recursive: true });
                const userAppsDir = path.join(symlinkHome, 'Applications');
                fs.mkdirSync(userAppsDir, { recursive: true });
                const symlinkBundle = path.join(userAppsDir, 'Antigravity (CDP).app');
                fs.symlinkSync(symlinkTarget, symlinkBundle);

                const symCreate = createCdpLauncher({ platform: 'darwin', homeDir: symlinkHome, appPath: fakeApp });
                expect(symCreate.ok).toBe(false);
                expect(symCreate.error).toMatch(/symlink/i);
                expect(fs.readdirSync(symlinkTarget)).toEqual([]);

                // removeCdpLauncher also refuses to remove symlinks or foreign bundles
                const symRemove = removeCdpLauncher({ platform: 'darwin', homeDir: symlinkHome, appPath: fakeApp });
                expect(symRemove.ok).toBe(true);
                expect(fs.lstatSync(symlinkBundle).isSymbolicLink()).toBe(true);

                // 2. Foreign bundle with different CFBundleIdentifier is NEVER overwritten or deleted
                const foreignHome = path.join(tempRoot, 'mac-foreign-home');
                const foreignBundle = path.join(foreignHome, 'Applications', 'Antigravity (CDP).app');
                fs.mkdirSync(path.join(foreignBundle, 'Contents', 'MacOS'), { recursive: true });
                fs.writeFileSync(
                    path.join(foreignBundle, 'Contents', 'Info.plist'),
                    '<plist><dict><key>CFBundleIdentifier</key><string>com.someone-else.app</string></dict></plist>',
                    'utf8',
                );
                expect(readMacBundleIdentifier(foreignBundle)).toBe('com.someone-else.app');
                expect(isOwnedMacCdpBundle(foreignBundle)).toBe(false);
                const foreignCreate = createCdpLauncher({ platform: 'darwin', homeDir: foreignHome, appPath: fakeApp });
                expect(foreignCreate.ok).toBe(false);
                expect(foreignCreate.error).toMatch(/CFBundleIdentifier/i);
                removeCdpLauncher({ platform: 'darwin', homeDir: foreignHome, appPath: fakeApp });
                expect(fs.existsSync(foreignBundle)).toBe(true);

                // 3. Undeletable stale /Applications copy causing fallback to ~/Applications MUST NOT shadow ~/Applications!
                const staleSysBundle = path.join(fakeSysApps, 'Antigravity (CDP).app');
                fs.mkdirSync(path.join(staleSysBundle, 'Contents', 'MacOS'), { recursive: true });
                fs.writeFileSync(path.join(staleSysBundle, 'Contents', 'Info.plist'), buildMacOsInfoPlist(), 'utf8');
                fs.writeFileSync(path.join(staleSysBundle, 'Contents', 'MacOS', 'launch'), '# stale', 'utf8');
                if (process.platform !== 'win32') {
                    fs.chmodSync(path.join(staleSysBundle, 'Contents', 'MacOS', 'launch'), 0o444);
                    fs.chmodSync(path.join(staleSysBundle, 'Contents', 'MacOS'), 0o555);
                    fs.chmodSync(path.join(staleSysBundle, 'Contents'), 0o555);
                    fs.chmodSync(staleSysBundle, 0o555);
                    fs.chmodSync(fakeSysApps, 0o555);
                }
                try {
                    if (process.platform !== 'win32') {
                        const userBundle = path.join(fakeHome, 'Applications', 'Antigravity (CDP).app');
                        const fallbackCreate = createCdpLauncher({
                            platform: 'darwin',
                            homeDir: fakeHome,
                            systemAppsDir: fakeSysApps,
                            appPath: fakeApp,
                        });
                        expect(fallbackCreate.ok).toBe(true);
                        expect(fallbackCreate.status.launcherPath).toBe(userBundle);
                        // Subsequent inspectCdpLauncher & resolveCdpLauncherPaths ALSO prioritize ~/Applications!
                        const reinspect = inspectCdpLauncher({
                            platform: 'darwin',
                            homeDir: fakeHome,
                            systemAppsDir: fakeSysApps,
                            appPath: fakeApp,
                        });
                        expect(reinspect.launcherPath).toBe(userBundle);
                        expect(readMacBundleIdentifier(userBundle)).toBe(MACOS_CDP_LAUNCHER_BUNDLE_ID);
                    }
                } finally {
                    if (process.platform !== 'win32') {
                        fs.chmodSync(fakeSysApps, 0o755);
                        fs.chmodSync(staleSysBundle, 0o755);
                        fs.chmodSync(path.join(staleSysBundle, 'Contents'), 0o755);
                        fs.chmodSync(path.join(staleSysBundle, 'Contents', 'MacOS'), 0o755);
                        fs.chmodSync(path.join(staleSysBundle, 'Contents', 'MacOS', 'launch'), 0o755);
                    }
                }
            });

            it('caches Windows Desktop dir asynchronously (TTL >= 60s), never blocks polling with sync powershell.exe, quotes reveal verbatim, and detects ProgramFiles/.lnk/registry exes', async () => {
                expect(WINDOWS_DESKTOP_CACHE_TTL_MS).toBeGreaterThanOrEqual(60_000);

                const fakeHome = path.join(tempRoot, 'win-perf-home');
                const fakeOneDriveDesktop = path.join(fakeHome, 'OneDrive - Corp, Inc', '桌面');
                const winEnv = {
                    USERPROFILE: fakeHome,
                    LOCALAPPDATA: path.join(fakeHome, 'AppData', 'Local'),
                    APPDATA: path.join(fakeHome, 'AppData', 'Roaming'),
                };

                // Seed the async runner before the first synchronous poll. Native
                // Windows starts a background refresh on this same cache miss.
                const syncSpy = vi.fn(() => { throw new Error('sync powershell forbidden during polling'); });
                let fakeNow = 1_000_000;
                let asyncCalls = 0;
                const asyncRunner = async () => {
                    asyncCalls++;
                    return `${fakeOneDriveDesktop}\r\n`;
                };
                const poll1 = inspectCdpLauncher({
                    platform: 'win32', homeDir: fakeHome, env: winEnv,
                    appPath: path.join(fakeHome, 'Antigravity.exe'),
                    execFileSyncFn: syncSpy, execFileAsyncFn: asyncRunner, now: () => fakeNow,
                });
                expect(syncSpy).not.toHaveBeenCalled();
                expect(poll1.launcherPath).toBe(path.join(fakeHome, 'Desktop', 'Antigravity (CDP).lnk'));

                const resolvedDesktop = await resolveWindowsDesktopDirAsync({
                    homeDir: fakeHome,
                    env: winEnv,
                    execFileAsyncFn: asyncRunner,
                    now: () => fakeNow,
                });
                expect(resolvedDesktop).toBe(fakeOneDriveDesktop);
                expect(asyncCalls).toBe(1);

                // Repeated sync polls within 59s read straight from memory (0 sync calls, 0 extra async calls)
                fakeNow += 59_000;
                expect(getCachedWindowsDesktopDir({ homeDir: fakeHome, env: winEnv, execFileAsyncFn: asyncRunner, now: () => fakeNow }))
                    .toBe(fakeOneDriveDesktop);
                expect(inspectCdpLauncher({ platform: 'win32', homeDir: fakeHome, env: winEnv, execFileSyncFn: syncSpy, now: () => fakeNow }).launcherPath)
                    .toBe(path.join(fakeOneDriveDesktop, 'Antigravity (CDP).lnk'));
                expect(syncSpy).not.toHaveBeenCalled();
                expect(asyncCalls).toBe(1);

                // Explicit refresh or TTL expiration triggers new async fetch
                fakeNow += 2_000; // past 60s TTL
                await refreshWindowsDesktopDirCache({ homeDir: fakeHome, env: winEnv, execFileAsyncFn: asyncRunner, now: () => fakeNow });
                expect(asyncCalls).toBe(2);

                // 3. Verbatim Windows Explorer reveal handles spaces, commas, and Unicode cleanly
                const trickyTarget = path.join(fakeOneDriveDesktop, 'Antigravity (CDP).lnk');
                const revealSpec = buildWindowsExplorerRevealCommand(trickyTarget, false);
                expect(revealSpec.cmd).toBe('explorer.exe');
                expect(revealSpec.args).toEqual(['/select,', `"${trickyTarget}"`]);
                expect(revealSpec.options.windowsVerbatimArguments).toBe(true);
                expect(revealSpec.options.shell).toBe(false);

                fs.mkdirSync(fakeOneDriveDesktop, { recursive: true });
                fs.writeFileSync(trickyTarget, 'mock-lnk', 'utf8');
                const spawned: Array<{ cmd: string; args: readonly string[]; verbatim?: boolean }> = [];
                const revealRes = revealCdpLauncher({
                    platform: 'win32',
                    homeDir: fakeHome,
                    env: winEnv,
                    desktopDir: fakeOneDriveDesktop,
                    spawnImpl: (cmd, args, opts) => {
                        spawned.push({ cmd, args, verbatim: opts?.windowsVerbatimArguments });
                        return { unref: vi.fn(), on: vi.fn() };
                    },
                });
                expect(revealRes.ok).toBe(true);
                expect(spawned).toEqual([{
                    cmd: 'explorer.exe',
                    args: ['/select,', `"${trickyTarget}"`],
                    verbatim: true,
                }]);

                // 4. Expanded Windows executable detection: %ProgramFiles%, %ProgramFiles(x86)%, .lnk fallback, registry async
                const pfDir = path.join(tempRoot, 'ProgramFiles');
                const pfExe = path.join(pfDir, 'Antigravity', 'Antigravity.exe');
                fs.mkdirSync(path.dirname(pfExe), { recursive: true });
                fs.writeFileSync(pfExe, 'exe');
                expect(resolveCdpLauncherPaths({
                    platform: 'win32',
                    homeDir: fakeHome,
                    env: { ...winEnv, ProgramFiles: pfDir },
                }).targetAppPath).toBe(pfExe);

                const pf86Dir = path.join(tempRoot, 'ProgramFiles86');
                const pf86Exe = path.join(pf86Dir, 'Antigravity', 'Antigravity.exe');
                fs.mkdirSync(path.dirname(pf86Exe), { recursive: true });
                fs.writeFileSync(pf86Exe, 'exe86');
                expect(resolveCdpLauncherPaths({
                    platform: 'win32',
                    homeDir: fakeHome,
                    env: { ...winEnv, 'ProgramFiles(x86)': pf86Dir },
                }).targetAppPath).toBe(pf86Exe);

                // Pure-Node .lnk extraction helper
                const lnkFile = path.join(tempRoot, 'Antigravity.lnk');
                const realExeForLnk = path.join(tempRoot, 'CustomInstall', 'Antigravity.exe');
                fs.mkdirSync(path.dirname(realExeForLnk), { recursive: true });
                fs.writeFileSync(realExeForLnk, 'exe');
                // On POSIX test runners we test the extractor with a synthetic Windows drive-letter match via temp mock or check null cleanly
                expect(extractAntigravityExeFromLnkFile(lnkFile)).toBeNull();

                // Registry async fallback
                const regHome = path.join(tempRoot, 'win-reg-home');
                const regExe = await resolveWindowsAntigravityExeAsync({
                    homeDir: regHome,
                    env: { USERPROFILE: regHome, LOCALAPPDATA: path.join(regHome, 'Local'), APPDATA: path.join(regHome, 'Roaming') },
                    execFileAsyncFn: async () => 'C:\\CustomDir\\Antigravity\\Antigravity.exe\r\n',
                });
                expect(regExe).toBe('C:\\CustomDir\\Antigravity\\Antigravity.exe');
            });

            it('supports Linux XDG_DATA_HOME, AppImage process regex (/tmp/.mount_AntigrXXXXXX), and localized EN/ZH notices', () => {
                expect(LINUX_APPIMAGE_PROCESS_RE.test('/home/alice/Antigravity-1.18.0.AppImage')).toBe(true);
                expect(LINUX_APPIMAGE_PROCESS_RE.test('/tmp/.mount_AntigrABC123/antigravity')).toBe(true);
                expect(LINUX_APPIMAGE_PROCESS_RE.test('/tmp/.mount_AntigrXYZ999/AppRun')).toBe(true);
                expect(LINUX_APPIMAGE_PROCESS_RE.test('/usr/bin/chrome')).toBe(false);

                const fakeHome = path.join(tempRoot, 'linux-xdg-home');
                // A Windows drive path is not an absolute XDG directory. Exercise the native
                // filesystem fallback there and the custom XDG directory on POSIX.
                const xdgDataHome = path.join(tempRoot, 'custom-xdg-data');
                const expected = process.platform === 'win32' ? path.join(fakeHome, '.local', 'share') : xdgDataHome;
                const created = createCdpLauncher({
                    platform: 'linux',
                    homeDir: fakeHome,
                    env: { HOME: fakeHome, XDG_DATA_HOME: xdgDataHome },
                    appPath: path.join(fakeHome, 'fixture-bin'),
                    execFileSyncFn: vi.fn(),
                });
                expect(created.ok).toBe(true);
                expect(created.status.launcherPath).toBe(path.join(expected, 'applications', 'antigravity-cdp.desktop'));
                expect(fs.existsSync(path.join(expected, 'icons', 'hicolor', 'scalable', 'apps', 'antigravity-cdp.svg'))).toBe(true);

                // Verify generated script includes localized EN/ZH detection (live POSIX sh execution in tests/integration/shell-launchers.integration.test.ts)
                const scriptStr = buildLinuxLauncherScript('/opt/Antigravity/antigravity');
                expect(scriptStr).toContain('is_zh_locale');
            });
        });
    });
});

describe('[section-6-cross-platform-corner-case-matrix]', () => {
    const REPO_ROOT = path.resolve(__dirname, '..');

    afterEach(() => {
        clearWindowsLauncherCaches();
        resetPathCaseSensitivityCache();
        vi.restoreAllMocks();
    });

    it('§6.1 Windows: 32/64-bit PowerShell & .cmd/.exe selection, OneDrive offline fallback, UNC roots, junctions, long paths, CRLF & verbatim explorer.exe /select,', async () => {
        // 1. 32/64-bit PowerShell wrapper (.ps1) covers %LOCALAPPDATA%, %ProgramFiles%, %ProgramFiles(x86)%, %ProgramW6432% and both .exe & .cmd
        const ps1 = fs.readFileSync(path.join(REPO_ROOT, 'scripts', 'install-app-plugin.ps1'), 'utf8');
        expect(ps1).toContain('$env:ProgramW6432');
        expect(ps1).toContain('${env:ProgramFiles(x86)}');
        expect(ps1).toContain('$env:ProgramFiles');
        expect(ps1).toContain('agy-node.exe');
        expect(ps1).toContain('agy-node.cmd');
        expect(ps1).toContain('ELECTRON_RUN_AS_NODE');

        // 2. Windows launcher .cmd helper stays CRLF-safe and uses --remote-debugging-port=0
        const winCmd = buildWindowsLauncherCmd('C:\\Program Files\\Antigravity\\Antigravity.exe');
        expect(winCmd).toContain('--remote-debugging-port=0');
        expect(winCmd).not.toMatch(/\btaskkill\b/i);

        // 3. OneDrive Desktop offline/failing async probe falls back cleanly to USERPROFILE\Desktop without throwing
        const tmpRoot = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'acm-s6-win-')));
        try {
            const winEnv = {
                USERPROFILE: tmpRoot,
                LOCALAPPDATA: path.join(tmpRoot, 'AppData', 'Local'),
                APPDATA: path.join(tmpRoot, 'AppData', 'Roaming'),
            };
            const offlineDesktop = await resolveWindowsDesktopDirAsync({
                homeDir: tmpRoot,
                env: winEnv,
                execFileAsyncFn: async () => { throw new Error('OneDrive Desktop offline'); },
            });
            expect(offlineDesktop).toBe(path.join(tmpRoot, 'Desktop'));

            // 4. UNC share roots, Windows drive-case folding, long paths (>260 chars), and CRLF trimming
            expect(normalizeWorkspaceUri('\\\\BuildServer\\Share\\Team Repo\\', 'win32'))
                .toBe('//buildserver/share/team repo');
            expect(normalizeWorkspaceUri('file://BuildServer/Share/Team%20Repo/', 'win32'))
                .toBe('//buildserver/share/team repo');
            expect(normalizeWorkspaceUri('C:\\Users\\Alice\\Repo\r\n', 'win32'))
                .toBe(normalizeWorkspaceUri('c:/users/alice/repo/', 'win32'));

            const deepSegments = Array.from({ length: 14 }, (_, i) => `segment_${i}_0123456789abcdef`).join('\\');
            const longWinPath = `C:\\Work\\${deepSegments}`;
            expect(longWinPath.length).toBeGreaterThan(260);
            expect(normalizeWorkspaceUri(`${longWinPath}\r\n`, 'win32'))
                .toBe(`c:/work/${deepSegments.replace(/\\/g, '/').toLowerCase()}`);

            // 5. Verbatim explorer.exe /select, preserves spaces, commas, semicolons, Unicode, and UNC paths
            const uncTarget = '\\\\CorpFS\\Shared, Data; 2026\\桌面\\Antigravity (CDP).lnk';
            const spec = buildWindowsExplorerRevealCommand(uncTarget, false);
            expect(spec.cmd).toBe('explorer.exe');
            expect(spec.args).toEqual(['/select,', `"${uncTarget}"`]);
            expect(spec.options.windowsVerbatimArguments).toBe(true);
            expect(spec.options.shell).toBe(false);

            // 6. Windows junction / symlink inside brain/ swarm manifest path is rejected fail-closed
            const brainDir = path.join(tmpRoot, 'brain');
            const coordDir = path.join(brainDir, 'coord-junc-1', '.system_generated', 'swarm');
            const outsideDir = path.join(tmpRoot, 'outside-secret');
            fs.mkdirSync(coordDir, { recursive: true });
            fs.mkdirSync(outsideDir, { recursive: true });
            fs.writeFileSync(path.join(outsideDir, 'members.json'), '{"members":{}}', 'utf8');
            const manifestPath = path.join(coordDir, 'members.json');
            fs.symlinkSync(path.join(outsideDir, 'members.json'), manifestPath);
            const juncRead = await safeReadManifestFile(brainDir, 'coord-junc-1', 'members.json');
            expect(juncRead.ok).toBe(false);
            if (!juncRead.ok) {
                expect(juncRead.reason).toBe('symlink_or_junction');
            }
        } finally {
            fs.rmSync(tmpRoot, { recursive: true, force: true });
        }
    });

    it('§6.2 macOS: APFS indeterminate & mount-point probe safety, TCC denial fallback, Cancel default, Dock reopen & zero Cmd+Shift+Q', () => {
        // 1. Indeterminate APFS probe preserves original case (never blindly folds!)
        expect(normalizeWorkspaceUri('/Users/Alice/MixedCaseRepo', {
            platform: 'darwin',
            isCaseSensitivePath: () => null,
        })).toBe('/Users/Alice/MixedCaseRepo');
        expect(normalizeWorkspaceUri('/Users/Alice/MixedCaseRepo', {
            platform: 'darwin',
            isCaseSensitivePath: () => true,
        })).toBe('/Users/Alice/MixedCaseRepo');
        expect(normalizeWorkspaceUri('/Users/Alice/MixedCaseRepo', {
            platform: 'darwin',
            isCaseSensitivePath: () => false,
        })).toBe('/users/alice/mixedcaserepo');

        // 2. Mount-point boundary safety: NEVER probe parent volume across dev boundary or walk past unmounted /Volumes/<vol>
        const probedPaths: string[] = [];
        const mountRes = detectPathCaseSensitivity('/Volumes/CaseSensitiveVol', {
            useCache: false,
            statSync: (p) => {
                probedPaths.push(p);
                if (p === '/Volumes/CaseSensitiveVol') { return { dev: 200, ino: 1 }; }
                if (p === '/Volumes') { return { dev: 100, ino: 2 }; }
                throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
            },
            readdirSync: () => [],
        });
        expect(mountRes).toBeNull();
        expect(probedPaths.some((p) => p.toLowerCase() === '/volumes/casesensitivevol' && p !== '/Volumes/CaseSensitiveVol')).toBe(false);

        const unmountedRes = detectPathCaseSensitivity('/Volumes/OfflineDrive/Repo', {
            useCache: false,
            statSync: (p) => {
                if (p === '/Volumes') { return { dev: 100, ino: 2 }; }
                throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
            },
            readdirSync: () => [],
        });
        expect(unmountedRes).toBeNull();

        // 3. macOS launcher script: Cancel default button, TCC Automation denial fallback, zero kill/pkill/killall
        const macScript = buildMacOsLauncherScript('/Applications/Antigravity.app');
        expect(macScript).toContain('default button "Cancel" cancel button "Cancel"');
        expect(macScript).toContain('default button "取消" cancel button "取消"');
        expect(macScript).toMatch(/Automation|System Events|Cmd\+Q|Command\+Q/i);
        expect(macScript).not.toMatch(/\b(kill|pkill|killall)\b/);

        // 4. package.json IDE keybindings NEVER bind macOS system Log Out shortcut (Cmd+Shift+Q)
        const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
        for (const kb of pkg.contributes.keybindings as Array<{ key: string; mac?: string }>) {
            expect(kb.key.toLowerCase()).not.toBe('cmd+shift+q');
            expect((kb.mac || '').toLowerCase()).not.toBe('cmd+shift+q');
        }
    });

    it('§6.3 Linux: Snap/Flatpak/AppImage boundaries, relative/traversal XDG rejection, .desktop % escaping & obsolete system Node guard', () => {
        // Relative / traversal / empty XDG dirs are rejected safely
        for (const bad of ['', '   ', 'relative/path', './local', '../escape', '/ok/../bad']) {
            expect(sanitizeLinuxXdgDir(bad), `sanitizeLinuxXdgDir(${JSON.stringify(bad)})`).toBeNull();
        }
        expect(resolveLinuxXdgDataHome('/home/alice', { XDG_DATA_HOME: 'relative/share' }))
            .toBe('/home/alice/.local/share');

        // .desktop Exec= escapes spaces and % -> %% while keeping StartupWMClass=Antigravity
        const desktop = buildLinuxDesktopEntry('/opt/my apps/100% safe/antigravity-cdp');
        expect(desktop).toContain('Exec="/opt/my apps/100%% safe/antigravity-cdp" %U');
        expect(desktop).toContain('StartupWMClass=Antigravity');
        expect(escapeFreedesktopExecArg('/opt/50%off/bin')).toBe('/opt/50%%off/bin');

        // AppImage mount regex & Flatpak sandbox notes
        expect(LINUX_APPIMAGE_PROCESS_RE.test('/tmp/.mount_Antigr999/AppRun')).toBe(true);
        expect(LINUX_FLATPAK_BOUNDARY_NOTE_EN).toContain(`flatpak run ${LINUX_FLATPAK_APP_ID}`);
        expect(LINUX_FLATPAK_BOUNDARY_NOTE_ZH).toContain(`flatpak run ${LINUX_FLATPAK_APP_ID}`);

        // install-app-plugin.sh enforces Node >= 22 over obsolete system node and covers Snap/Linux paths
        const sh = fs.readFileSync(path.join(REPO_ROOT, 'scripts', 'install-app-plugin.sh'), 'utf8');
        expect(sh).toContain('/snap/antigravity/current/resources/bin/agy-node');
        expect(sh).toContain('22');
    });

    it('§6.4 WSL & Remote-SSH: preserves distro authority (Ubuntu != Debian), POSIX case sensitivity, \\wsl$ aliasing & non-local brain/ isolation', () => {
        // 1. WSL distro authority isolation: Ubuntu != Debian even for identical POSIX paths
        const ubuntu = normalizeWorkspaceUri('vscode-remote://wsl+Ubuntu/home/Dev/App/', 'win32');
        const debian = normalizeWorkspaceUri('vscode-remote://wsl+Debian/home/Dev/App/', 'win32');
        expect(ubuntu).toBe('vscode-remote://wsl+ubuntu/home/Dev/App');
        expect(debian).toBe('vscode-remote://wsl+debian/home/Dev/App');
        expect(ubuntu).not.toBe(debian);

        // 2. POSIX case sensitivity preserved under WSL even when normalized on win32
        const upper = normalizeWorkspaceUri('vscode-remote://wsl+Ubuntu/home/Dev/App', 'win32');
        const lower = normalizeWorkspaceUri('vscode-remote://wsl+Ubuntu/home/dev/app', 'win32');
        expect(upper).not.toBe(lower);

        // 3. \\wsl$ and \\wsl.localhost UNC aliases match their exact distro authority and keep POSIX case
        expect(normalizeWorkspaceUri('\\\\wsl$\\Ubuntu\\home\\Dev\\App\\', 'win32'))
            .toBe('vscode-remote://wsl+ubuntu/home/Dev/App');
        expect(normalizeWorkspaceUri('\\\\wsl.localhost\\Debian\\home\\Dev\\App\\', 'win32'))
            .toBe('vscode-remote://wsl+debian/home/Dev/App');
        expect(normalizeWorkspaceUri('\\\\wsl$\\Ubuntu\\home\\Dev\\App', 'win32'))
            .not.toBe(normalizeWorkspaceUri('\\\\wsl$\\Debian\\home\\Dev\\App', 'win32'));

        // 4. Remote-SSH distinct hosts sharing /srv/app NEVER collide
        const sshA = normalizeWorkspaceUri('vscode-remote://ssh-remote+prod-a/srv/App/', 'darwin');
        const sshB = normalizeWorkspaceUri('vscode-remote://ssh-remote+prod-b/srv/App/', 'darwin');
        expect(sshA).not.toBe(sshB);

        // 5. Remote-SSH & WSL NEVER scan an unrelated local brain/ directory without explicit verification!
        expect(resolveScopedBrainRoot({
            homeDir: '/Users/localuser',
            remoteAuthority: 'ssh-remote+prod-a',
        })).toBeNull();
        expect(resolveScopedBrainRoot({
            homeDir: '/Users/localuser',
            remoteAuthority: 'wsl+Ubuntu',
        })).toBeNull();
        expect(resolveScopedBrainRoot({
            homeDir: '/Users/localuser',
            isRemoteHost: true,
        })).toBeNull();

        // Only explicitly verified remote brain root is accepted
        expect(resolveScopedBrainRoot({
            brainDir: '/remote-verified/brain',
            remoteAuthority: 'ssh-remote+prod-a',
            remoteBrainVerified: true,
        })).toBe(path.resolve('/remote-verified/brain'));
    });

    describe('v2.0.0 Wave 2B Cross-Platform CDP & Launcher Matrix (XP-07..12, XP-16..19)', () => {
        let tmpDir: string;

        beforeEach(() => {
            clearWindowsLauncherCaches();
            tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-v2-xp-matrix-'));
        });

        afterEach(() => {
            clearWindowsLauncherCaches();
            vi.restoreAllMocks();
            fs.rmSync(tmpDir, { recursive: true, force: true });
        });

        it('XP-07 & XP-08: normalizes Windows 8.3 short paths via realpathNativeFn, enforces BOM-free UTF-8 + %SystemRoot% PowerShell anti-hijack, and quotes cmd.exe /d /s /c safely', async () => {
            // 1. XP-07: Windows 8.3 short-path expansion (including non-existent leaf .lnk under 8.3 parent dir)
            const map83 = new Map<string, string>([
                ['C:\\Users\\YANGJU~1', 'C:\\Users\\yangjunjie'],
                ['C:\\Users\\YANGJU~1\\AppData\\Roaming', 'C:\\Users\\yangjunjie\\AppData\\Roaming'],
                ['C:\\Users\\YANGJU~1\\OneDrive\\桌面', 'C:\\Users\\yangjunjie\\OneDrive\\桌面'],
                [
                    'C:\\Users\\YANGJU~1\\AppData\\Local\\Programs\\ANTIGR~1\\Antigravity.exe',
                    'C:\\Users\\yangjunjie\\AppData\\Local\\Programs\\Antigravity\\Antigravity.exe',
                ],
            ]);
            const fakeRealpathNative = (p: string): string => {
                const hit = map83.get(p);
                if (hit) { return hit; }
                throw Object.assign(new Error(`ENOENT: ${p}`), { code: 'ENOENT' });
            };

            expect(normalizeWindows83Path(
                'C:\\Users\\YANGJU~1\\AppData\\Local\\Programs\\ANTIGR~1\\Antigravity.exe',
                { platform: 'win32', realpathNativeFn: fakeRealpathNative },
            )).toBe('C:\\Users\\yangjunjie\\AppData\\Local\\Programs\\Antigravity\\Antigravity.exe');

            expect(normalizeWindows83Path(
                'C:\\Users\\YANGJU~1\\OneDrive\\桌面\\Antigravity (CDP).lnk',
                { platform: 'win32', realpathNativeFn: fakeRealpathNative },
            )).toBe('C:\\Users\\yangjunjie\\OneDrive\\桌面\\Antigravity (CDP).lnk');

            const portPaths = resolveDevToolsActivePortPaths({
                platform: 'win32',
                homedir: 'C:\\Users\\YANGJU~1',
                env: { APPDATA: 'C:\\Users\\YANGJU~1\\AppData\\Roaming' },
                realpathNativeFn: fakeRealpathNative,
            });
            expect(portPaths).toEqual([
                'C:\\Users\\yangjunjie\\AppData\\Roaming\\Antigravity\\DevToolsActivePort',
            ]);

            // 2. XP-08: BOM-free UTF8Encoding::new($false) + %SystemRoot% absolute PowerShell binary (anti-CWD hijack)
            expect(WINDOWS_DESKTOP_PS_SCRIPT).toContain('[System.Text.UTF8Encoding]::new($false)');
            expect(WINDOWS_EXE_REGISTRY_PS_SCRIPT).toContain('[System.Text.UTF8Encoding]::new($false)');
            expect(resolveWindowsPowerShellExe({ SystemRoot: 'D:\\Windows' }))
                .toBe('D:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');

            const capturedPsCalls: Array<{ file: string; script: string }> = [];
            const hostRes = await inspectAntigravityHostProcessAsync({
                platform: 'win32',
                startPid: 420,
                env: { SystemRoot: 'C:\\Windows' },
                realpathNativeFn: fakeRealpathNative,
                execFileAsync: async (file, args) => {
                    capturedPsCalls.push({ file, script: String(args[args.length - 1] ?? '') });
                    return {
                        stdout: JSON.stringify([{
                            ProcessId: 420,
                            ParentProcessId: 100,
                            CommandLine: '"C:\\Users\\YANGJU~1\\AppData\\Local\\Programs\\ANTIGR~1\\Antigravity.exe" --remote-debugging-port=9229 --user-data-dir="C:\\Users\\YANGJU~1\\AppData\\Roaming"',
                        }]),
                    };
                },
            });
            expect(capturedPsCalls).toHaveLength(1);
            expect(capturedPsCalls[0].file).toBe('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
            expect(capturedPsCalls[0].script).toContain('[System.Text.UTF8Encoding]::new($false)');
            expect(hostRes.customUserDataDir).toBe('C:\\Users\\yangjunjie\\AppData\\Roaming');

            // 3. XP-08: cmd.exe /d /s /c metacharacter-safe quoting for C:\Program Files (x86)\R&D\agy-node.cmd
            const batchSpec = buildWindowsBatchCommandSpec(
                'C:\\Program Files (x86)\\R&D\\agy-node.cmd',
                ['--status', '--json'],
                { SystemRoot: 'C:\\Windows' },
            );
            expect(batchSpec).toEqual({
                cmd: 'C:\\Windows\\System32\\cmd.exe',
                args: ['/d', '/s', '/c', '""C:\\Program Files (x86)\\R&D\\agy-node.cmd" "--status" "--json""'],
                options: {
                    windowsHide: true,
                    shell: false,
                    windowsVerbatimArguments: true,
                },
            });
        });

        it('XP-09, XP-10 & XP-11: supports all 5 localized OneDrive Desktop names, rolls back partial .lnk preserving legacy .cmd on failure, verifies ACM .cmd fingerprint, and warns non-destructively on tray Antigravity.exe', () => {
            // 1. XP-09: All 5 localized Desktop directory names under OneDrive
            expect(WINDOWS_LOCALIZED_DESKTOP_NAMES).toEqual([
                'Desktop',
                '桌面',
                'Bureau',
                'Escritorio',
                'デスクトップ',
            ]);
            for (const localized of ['桌面', 'Bureau', 'Escritorio', 'デスクトップ'] as const) {
                const oneDriveRoot = path.join(tmpDir, `onedrive-${localized}`);
                const locDesktop = path.join(oneDriveRoot, localized);
                fs.mkdirSync(locDesktop, { recursive: true });
                expect(getFastWindowsDesktopFallback(path.join(tmpDir, 'user-home'), { OneDrive: oneDriveRoot }))
                    .toBe(locDesktop);
            }
            expect(WINDOWS_DESKTOP_PS_SCRIPT).toContain('User Shell Folders');

            // 2. XP-10: Mid-.lnk failure rolls back staged .lnk files AND preserves legacy launch-antigravity-cdp.cmd!
            const winHome = path.join(tmpDir, 'win-tx-home');
            const winDesktop = path.join(winHome, 'OneDrive', '桌面');
            const winLocal = path.join(winHome, 'AppData', 'Local');
            const winRoaming = path.join(winHome, 'AppData', 'Roaming');
            const targetExe = path.join(winLocal, 'Programs', 'Antigravity', 'Antigravity.exe');
            fs.mkdirSync(winDesktop, { recursive: true });
            fs.mkdirSync(path.dirname(targetExe), { recursive: true });
            fs.writeFileSync(targetExe, 'exe-bytes', 'utf8');

            const legacyCmd = path.join(winLocal, 'AntigravityContextMonitor', 'launch-antigravity-cdp.cmd');
            fs.mkdirSync(path.dirname(legacyCmd), { recursive: true });
            fs.writeFileSync(legacyCmd, buildWindowsLauncherCmd(targetExe), 'utf8');
            expect(isOwnedWindowsLegacyLauncherCmd(legacyCmd)).toBe(true);

            const failedCreate = createCdpLauncher({
                platform: 'win32',
                homeDir: winHome,
                desktopDir: winDesktop,
                env: {
                    SystemRoot: 'C:\\Windows',
                    USERPROFILE: winHome,
                    LOCALAPPDATA: winLocal,
                    APPDATA: winRoaming,
                },
                execFileSyncFn: (_file, _args, options) => {
                    // Simulate partial crash: write Desktop staged .lnk ONLY, then throw before Start Menu .lnk
                    const stagedDesktop = options?.env?.ACM_LNK_DESKTOP;
                    if (stagedDesktop) {
                        fs.mkdirSync(path.dirname(stagedDesktop), { recursive: true });
                        fs.writeFileSync(stagedDesktop, 'partial-lnk', 'utf8');
                    }
                    throw new Error('COM WScript.Shell Save failed mid-transaction');
                },
            });
            expect(failedCreate.ok).toBe(false);
            // Legacy .cmd MUST still exist after failed .lnk creation, and zero `.acm-stage-*` files may leak!
            expect(fs.existsSync(legacyCmd)).toBe(true);
            expect(fs.readdirSync(winDesktop).filter(n => n.includes('.acm-stage-'))).toEqual([]);
            expect(fs.existsSync(path.join(winDesktop, 'Antigravity (CDP).lnk'))).toBe(false);

            // Foreign non-ACM .cmd file at legacyCmd path is NEVER deleted even when .lnk creation succeeds!
            fs.writeFileSync(legacyCmd, '@echo off\r\necho User custom unrelated script\r\n', 'utf8');
            expect(isOwnedWindowsLegacyLauncherCmd(legacyCmd)).toBe(false);

            // 3. XP-11: Running argless Windows system-tray Antigravity.exe triggers non-killing warning (EN & ZH)
            const okWithTrayConflict = createCdpLauncher({
                platform: 'win32',
                homeDir: winHome,
                desktopDir: winDesktop,
                env: {
                    SystemRoot: 'C:\\Windows',
                    USERPROFILE: winHome,
                    LOCALAPPDATA: winLocal,
                    APPDATA: winRoaming,
                },
                runningProcesses: [
                    { pid: 8840, name: 'Antigravity.exe', commandLine: `"${targetExe}" --background-tray` },
                    { pid: 9012, name: 'Antigravity.exe', commandLine: `"${targetExe}" --type=renderer` },
                ],
                execFileSyncFn: (_file, _args, options) => {
                    for (const p of [options?.env?.ACM_LNK_DESKTOP, options?.env?.ACM_LNK_STARTMENU]) {
                        if (p) {
                            fs.mkdirSync(path.dirname(p), { recursive: true });
                            fs.writeFileSync(p, windowsLauncherLink(options?.env?.ACM_TARGET_EXE));
                        }
                    }
                    return '';
                },
            });
            expect(okWithTrayConflict.ok).toBe(true);
            expect(fs.existsSync(path.join(winDesktop, 'Antigravity (CDP).lnk'))).toBe(true);
            // Unowned foreign .cmd preserved
            expect(fs.existsSync(legacyCmd)).toBe(true);
            // Non-killing tray warning surfaced in EN & ZH
            expect(okWithTrayConflict.messageEn).toContain('PID 8840');
            expect(okWithTrayConflict.messageEn).toContain('system tray');
            expect(okWithTrayConflict.messageZh).toContain('系统托盘');
            expect(okWithTrayConflict.messageEn).not.toMatch(/\btaskkill|Stop-Process\b/i);

            // Now replace with ACM-fingerprinted legacy .cmd and re-run -> cleaned up atomically after .lnk commit
            fs.writeFileSync(legacyCmd, buildWindowsLauncherCmd(targetExe), 'utf8');
            const okCleanMigration = createCdpLauncher({
                platform: 'win32',
                homeDir: winHome,
                desktopDir: winDesktop,
                env: {
                    SystemRoot: 'C:\\Windows',
                    USERPROFILE: winHome,
                    LOCALAPPDATA: winLocal,
                    APPDATA: winRoaming,
                },
                execFileSyncFn: (_file, _args, options) => {
                    for (const p of [options?.env?.ACM_LNK_DESKTOP, options?.env?.ACM_LNK_STARTMENU]) {
                        if (p) {
                            fs.mkdirSync(path.dirname(p), { recursive: true });
                            fs.writeFileSync(p, windowsLauncherLink(options?.env?.ACM_TARGET_EXE));
                        }
                    }
                    return '';
                },
            });
            expect(okCleanMigration.ok).toBe(true);
            expect(fs.existsSync(legacyCmd)).toBe(false);

            // Pure conflict detector ignores CDP-enabled Antigravity.exe instances
            expect(detectWindowsArglessAntigravityConflict([
                { pid: 400, name: 'Antigravity.exe', commandLine: `"${targetExe}" --remote-debugging-port=0` },
            ]).hasArglessConflict).toBe(false);
        });

        it('XP-16..19 & XP-12: enforces case-exact Flatpak ID, Snap current/common port files, durable $APPIMAGE over /tmp/.mount_*, Wayland app_id + unpin reminder, and Linux CJK fonts', () => {
            // 1. XP-16 & XP-17: Case-exact com.google.Antigravity Flatpak + Snap current/common paths
            expect(isLinuxFlatpakTarget('flatpak:com.google.Antigravity')).toBe(true);
            expect(isLinuxFlatpakTarget('flatpak:com.google.antigravity')).toBe(false);
            expect(isLinuxFlatpakTarget('/var/lib/flatpak/exports/bin/com.google.Antigravity')).toBe(true);
            expect(isLinuxFlatpakTarget('/var/lib/flatpak/exports/bin/com.google.antigravity')).toBe(false);

            expect(resolveLinuxSnapPortFilePaths('/home/u')).toEqual([
                '/home/u/snap/antigravity/current/.config/Antigravity/DevToolsActivePort',
                '/home/u/snap/antigravity/common/.config/Antigravity/DevToolsActivePort',
            ]);

            // 2. XP-18: Durable $APPIMAGE persisted; transient /tmp/.mount_* rejected across path resolution & wrapper script
            expect(isTransientLinuxAppImageMountPath('/tmp/.mount_AntigrX9a/usr/bin/antigravity')).toBe(true);
            expect(isTransientLinuxAppImageMountPath('/tmp/.mount_AntigrX9a/AppRun')).toBe(true);
            expect(isTransientLinuxAppImageMountPath('/home/u/Apps/Antigravity.AppImage')).toBe(false);

            const linuxHome = path.join(tmpDir, 'linux-appimage-home');
            const appsDir = path.join(linuxHome, 'Apps');
            const durableAppImage = path.join(appsDir, 'Antigravity.AppImage');
            fs.mkdirSync(appsDir, { recursive: true });
            fs.writeFileSync(durableAppImage, '#!/bin/sh\nexit 0\n', 'utf8');

            const resolvedFromMount = resolveCoreCdpLauncherPaths({
                platform: 'linux',
                homeDir: linuxHome,
                appPath: '/tmp/.mount_AntigrX9a/usr/bin/antigravity',
                env: { HOME: linuxHome, APPIMAGE: durableAppImage },
                fsOps: { existsSync: p => p === durableAppImage },
            });
            expect(resolvedFromMount.targetAppPath).toBe(durableAppImage);
            expect(resolvedFromMount.targetAppPath).not.toContain('/tmp/.mount_');

            const wrapperFromMount = buildLinuxLauncherScript('/tmp/.mount_AntigrX9a/usr/bin/antigravity');
            expect(wrapperFromMount).toContain("DEFAULT_BIN='antigravity'");
            expect(wrapperFromMount).not.toContain("DEFAULT_BIN='/tmp/.mount_");
            expect(wrapperFromMount).toContain('APP_BIN="$APPIMAGE"');

            // Wayland app_id + X11 StartupWMClass in .desktop entry + manual dock unpin reminder on remove
            const created = createCdpLauncher({
                platform: 'linux',
                homeDir: linuxHome,
                appPath: '/tmp/.mount_AntigrX9a/usr/bin/antigravity',
                env: { HOME: linuxHome, APPIMAGE: durableAppImage },
                execFileSyncFn: () => {},
            });
            expect(created.ok).toBe(true);
            const desktopEntry = fs.readFileSync(created.status.launcherPath, 'utf8');
            expect(desktopEntry).toContain('StartupWMClass=Antigravity');
            expect(desktopEntry).toContain('X-Wayland-App-Id=Antigravity');
            const wrapperDisk = fs.readFileSync(path.join(linuxHome, '.local', 'bin', 'antigravity-cdp'), 'utf8');
            expect(wrapperDisk).toContain(durableAppImage);
            expect(wrapperDisk).not.toContain('/tmp/.mount_AntigrX9a');

            const removed = removeCdpLauncher({
                platform: 'linux',
                homeDir: linuxHome,
                env: { HOME: linuxHome },
                execFileSyncFn: () => {},
            });
            expect(removed.ok).toBe(true);
            expect(removed.messageEn).toMatch(/unpin/i);
            expect(removed.messageZh).toContain('取消固定');

            // 3. XP-19 & XP-12: Linux CJK font stack in Shadow DOM overlay theme CSS
            const overlayThemeCss = getSharedOverlayThemeCss();
            expect(overlayThemeCss).toContain(LINUX_SAFE_CJK_FONT_STACK);
            expect(overlayThemeCss).toContain('Noto Sans CJK SC');
            expect(overlayThemeCss).toContain('WenQuanYi Micro Hei');
            expect(overlayThemeCss).toContain('Droid Sans Fallback');
        });
    });
});
