export declare function identifier(title: string, taken: Set<string>): string;
export declare function binding(id: string, label: string, taken: Set<string>): string;
export declare const presets: Record<string, string[]>;
export declare const types: string[];
export declare function caption(field: {
    label?: string;
    name: string;
    file: boolean;
}): string;
