export declare const MORPHEUS_URL = "https://github.com/cpheinrich/morpheus.git";
interface VersionPin {
    version: string;
    revision: string;
}
interface Release extends VersionPin {
    tag: string;
}
interface PinInputs {
    project: string;
    scheme: string;
    remote?: () => string;
}
interface UpdateInputs extends PinInputs {
    resolvePackages?: (project: string, scratch: string, scheme: string) => void;
}
export declare function checkSwiftPin({ project, remote }: Omit<PinInputs, "scheme">): {
    pin: VersionPin;
    latest: Release;
};
export declare function updateSwiftPin(input: UpdateInputs): {
    changed: boolean;
    latest: Release;
};
export declare function runSwiftPin(root: string, mode: string | undefined): number;
export {};
