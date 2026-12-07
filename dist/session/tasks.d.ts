interface TaskBinding {
    root: string;
    task: string;
    pending?: boolean;
}
export declare function bindTask(cwd: string, task: string, sessionId?: string, pending?: boolean): Promise<void>;
export declare function boundTask(cwd: string, sessionId?: string): Promise<TaskBinding | null>;
/** Explicit recovery for one missing checkout, without changing any worktree or claim. */
export declare function unbindMissingTask(cwd: string, task: string, sessionId?: string): Promise<void>;
/** Move task-owned intake or idle search state; keep the source until a cross-volume copy succeeds. */
export declare function moveTaskData(source: string, destination: string): Promise<void>;
/** A device-local override keeps checkout placement independent of repository content. */
export declare function taskWorktreeRoot(): string;
/** Prepare only; the destination must be read/certified before claim can push. */
export declare function prepareTask(root: string, productDir: string, id: string): Promise<string | null>;
/** Resume by explicit roadmap identity, never by guessing which branch is meant. */
export declare function resumeTask(root: string, id: string, sessionId?: string): Promise<string>;
export interface TemporaryTask {
    root: string;
    task: string;
    gitDir: string;
}
export declare function temporaryTasks(common: string): Promise<TemporaryTask[]>;
/** A saved association may still belong to an open agent. Never erase another session's checkout. */
export declare function assertNoOtherTaskBindings(common: string, root: string, sessionId?: string, releaseStale?: boolean): Promise<void>;
/** Remove only bindings naming the removed path, including other provider sessions. */
export declare function clearTaskBindings(common: string, root: string): Promise<void>;
export {};
