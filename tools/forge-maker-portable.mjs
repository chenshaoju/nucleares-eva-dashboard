import { MakerBase } from "@electron-forge/maker-base";
import electronBuilder from "electron-builder";
import path from "node:path";

const { buildForge } = electronBuilder;

/**
 * Small Forge 8-native replacement for the unmaintained
 * @rabbitholesyndrome/electron-forge-maker-portable package. It wraps the
 * already-packaged Forge app directory in an electron-builder portable exe.
 */
export default class MakerPortable extends MakerBase {
    name = "portable";
    defaultPlatforms = ["win32"];
    requiredExternalBinaries = [];

    isSupportedOnCurrentPlatform() {
        return process.platform === "win32";
    }

    async make({ dir, targetArch, targetPlatform }) {
        if (targetPlatform !== "win32") {
            throw new Error("Portable exe can only be built for win32");
        }
        const config = this.config ?? {};
        // buildForge spreads our options after its own config, so set the
        // Forge make directory explicitly (out/make next to the packaged app).
        const makeDir = path.resolve(dir, "..", "make");
        return buildForge(
            { dir },
            {
                win: [`portable:${targetArch}`],
                config: {
                    ...config,
                    directories: {
                        ...(config.directories ?? {}),
                        output: makeDir,
                    },
                    artifactName: config.artifactName ?? "nucleares-dashboard ${version}.${ext}",
                },
            },
        );
    }
}
