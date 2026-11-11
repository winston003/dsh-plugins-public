window.__ModuleLoader__.load({
	id: 'dsh-task-board',
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		const react = require("react");
        let speechRemote = null;
        const speechObservers = new Set();
        const observeSpeech = fn => { speechObservers.add(fn); return () => speechObservers.delete(fn); };
        const setSpeechRemote = value => { speechRemote = value; for (const fn of speechObservers) fn(); };

        // BEGIN DSH RECORDING: vendored without behavior changes from
        // deepseek-harness packages/experimental/client-ui-voice-input/src/client/audio.ts
        // Source SHA-256: 890d7cf703ad664fc9aeb763ff6cd8d9baafc90e9ebae08d354c3f9458bf1b27; MIT. TypeScript erased with node:module.
        class RecordingError extends Error {
            kind;
            constructor(kind){
                super(kind), this.kind = kind;
                this.name = 'RecordingError';
            }
        }
        function encodeWave(samples) {
            const bytes = new Uint8Array(44 + samples.length * 2);
            const view = new DataView(bytes.buffer);
            const text = (at, value)=>{
                for(let i = 0; i < value.length; i++)bytes[at + i] = value.charCodeAt(i);
            };
            text(0, 'RIFF');
            view.setUint32(4, bytes.length - 8, true);
            text(8, 'WAVE');
            text(12, 'fmt ');
            view.setUint32(16, 16, true);
            view.setUint16(20, 1, true);
            view.setUint16(22, 1, true);
            view.setUint32(24, 16000, true);
            view.setUint32(28, 32000, true);
            view.setUint16(32, 2, true);
            view.setUint16(34, 16, true);
            text(36, 'data');
            view.setUint32(40, samples.length * 2, true);
            for (const [i, sample] of samples.entries()){
                const value = Math.max(-1, Math.min(1, sample));
                view.setInt16(44 + i * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true);
            }
            return bytes;
        }
        function audioBase64(bytes) {
            let text = '';
            for(let i = 0; i < bytes.length; i += 8192)text += String.fromCharCode(...bytes.subarray(i, i + 8192));
            return btoa(text);
        }
        class Recording {
            onDispose;
            deviceId;
            stream;
            recorder;
            context;
            analyser;
            samples = new Float32Array(256);
            chunks = [];
            lifetime = new AbortController();
            disposal;
            constructor(onDispose, deviceId = ''){
                this.onDispose = onDispose;
                this.deviceId = deviceId;
            }
            async preview(onError) {
                const devices = navigator.mediaDevices;
                if (!devices) throw new RecordingError('unavailable');
                let stream;
                try {
                    stream = await devices.getUserMedia({
                        audio: {
                            echoCancellation: true,
                            noiseSuppression: true,
                            ...this.deviceId === '' ? {} : {
                                deviceId: {
                                    exact: this.deviceId
                                }
                            }
                        },
                        video: false
                    });
                } catch (error) {
                    if (error instanceof DOMException) {
                        if (error.name === 'NotAllowedError') throw new RecordingError('permission');
                        if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') throw new RecordingError('deviceMissing');
                    }
                    throw error;
                }
                if (this.lifetime.signal.aborted) {
                    stream.getTracks().forEach((track)=>{
                        track.stop();
                    });
                    throw new RecordingError('cancelled');
                }
                this.stream = stream;
                try {
                    this.context = new AudioContext();
                    this.analyser = this.context.createAnalyser();
                    this.analyser.fftSize = this.samples.length;
                    this.context.createMediaStreamSource(stream).connect(this.analyser);
                    for (const track of stream.getTracks())track.addEventListener('ended', ()=>{
                        this.interrupted(onError);
                    }, {
                        signal: this.lifetime.signal
                    });
                } catch (error) {
                    await this.dispose();
                    throw error;
                }
            }
            async start(onError) {
                if (typeof MediaRecorder === 'undefined') throw new RecordingError('unavailable');
                await this.preview(onError);
                if (this.lifetime.signal.aborted) throw new RecordingError('cancelled');
                try {
                    this.recorder = new MediaRecorder(this.stream);
                    this.recorder.ondataavailable = (event)=>{
                        if (!this.lifetime.signal.aborted && event.data.size > 0) this.chunks.push(event.data);
                    };
                    this.recorder.onerror = ()=>{
                        this.interrupted(onError);
                    };
                    this.recorder.start();
                } catch (error) {
                    await this.dispose();
                    throw error;
                }
            }
            interrupted(onError) {
                if (this.lifetime.signal.aborted) return;
                void this.dispose().catch(()=>undefined);
                try {
                    onError?.(new RecordingError('interrupted'));
                } catch (error) {
                    console.error('Speech recording error handler failed', error);
                }
            }
            amplitude() {
                if (!this.analyser) return 0;
                this.analyser.getFloatTimeDomainData(this.samples);
                let sum = 0;
                for (const sample of this.samples)sum += sample * sample;
                return Math.sqrt(sum / this.samples.length);
            }
            deviceInfo() {
                const track = this.stream?.getAudioTracks()[0];
                return track ? {
                    label: track.label,
                    groupId: track.getSettings().groupId ?? ''
                } : undefined;
            }
            async stop(maxDurationSeconds) {
                const recorder = this.recorder;
                const context = this.context;
                if (!recorder || !context || recorder.state !== 'recording') {
                    await this.dispose();
                    throw new RecordingError('empty');
                }
                try {
                    await new Promise((resolve, reject)=>{
                        recorder.onstop = ()=>{
                            resolve();
                        };
                        recorder.onerror = ()=>{
                            reject(new RecordingError('empty'));
                        };
                        recorder.stop();
                    });
                    this.stream?.getTracks().forEach((track)=>{
                        track.stop();
                    });
                    this.lifetime.signal.throwIfAborted();
                    const blob = new Blob(this.chunks, {
                        type: recorder.mimeType
                    });
                    if (blob.size === 0) throw new RecordingError('empty');
                    const decoded = await context.decodeAudioData(await blob.arrayBuffer());
                    this.lifetime.signal.throwIfAborted();
                    const offline = new OfflineAudioContext(1, Math.max(1, Math.floor(Math.min(decoded.duration, maxDurationSeconds) * 16000)), 16000);
                    const source = offline.createBufferSource();
                    source.buffer = decoded;
                    source.connect(offline.destination);
                    source.start();
                    const resampled = await offline.startRendering();
                    this.lifetime.signal.throwIfAborted();
                    return encodeWave(resampled.getChannelData(0));
                } finally{
                    await this.dispose();
                }
            }
            dispose() {
                if (!this.disposal) {
                    const closing = Promise.withResolvers();
                    this.disposal = closing.promise;
                    void this.release().then(closing.resolve, closing.reject);
                }
                return this.disposal;
            }
            async release() {
                this.lifetime.abort(new RecordingError('cancelled'));
                if (this.recorder?.state === 'recording') this.recorder.stop();
                this.stream?.getTracks().forEach((track)=>{
                    track.stop();
                });
                this.stream = undefined;
                const context = this.context;
                this.context = undefined;
                this.analyser = undefined;
                this.chunks = [];
                try {
                    if (context && context.state !== 'closed') await context.close();
                } finally{
                    this.onDispose();
                }
            }
        }

        // END DSH RECORDING

		// ------------------------------------------------------------------
		// View model: pure state -> what to draw. No writes, no transition table.
		// The node-side guards own legality; duplicating it here would fork the contract.
		// ------------------------------------------------------------------
		const STATUS_LABELS = Object.freeze({
			backlog: '待梳理', todo: '待办', in_progress: '进行中', blocked: '已阻塞',
			review: '待验收', done: '已完成', cancelled: '已取消',
		});
		const ACTIVE_LIMIT = 1; // frozen parallelism: v0 allows exactly one in_progress

		const isProjectionMissing = (state) => state === undefined || state === null;
		const isEmptyBoard = (state) => !isProjectionMissing(state) && (state.tasks ?? []).length === 0;
		const shortId = (id) => typeof id !== 'string' ? '' : id.length <= 14 ? id : `${id.slice(0, 13)}…`;

		const toCard = (task) => {
			const dependsOn = task.dependsOn ?? [];
			return {
				id: task.id,
				status: task.status,
				shortId: shortId(task.id),
				title: task.title ?? '',
				description: typeof task.description === 'string' ? task.description : '',
				version: task.version,
				versionLabel: `v${task.version}`,
				priority: task.priority ?? 'normal',
				assignee: task.assignee ?? '',
				due: task.due ?? null,
				order: task.order,
				dependsOn,
				dependsOnLabel: dependsOn.length === 0 ? '' : `+${dependsOn.length}`,
                ...(Array.isArray(task.statusHistory)?{statusHistory:task.statusHistory}:{}),
			};
		};

		const toColumn = (column, tasks) => {
			const cards = tasks
				.filter((task) => task.column === column.id)
				.sort((left, right) => (left.order ?? 0) - (right.order ?? 0))
				.map(toCard);
			const accepts = column.statuses ?? [];
			const cap = accepts.includes('in_progress') ? ACTIVE_LIMIT : null;
			return {
				id: column.id,
				label: STATUS_LABELS[column.id] ?? column.name ?? column.id,
				accepts,
				count: cards.length,
				capacity: cap,
				capacityLabel: cap === null ? String(cards.length) : `${cards.length}/${cap}`,
				cards,
			};
		};

		const toColumns = (state) => {
			const board = state?.board;
			if (!board || !Array.isArray(board.columns)) return [];
			const tasks = state.tasks ?? [];
			return board.columns.map((column) => toColumn(column, tasks));
		};

		const toSummary = (state) => {
			const tasks = state?.tasks ?? [];
			return {
				total: tasks.length,
				active: tasks.filter((task) => task.status === 'in_progress').length,
				activeLimit: ACTIVE_LIMIT,
			};
		};

		const toPhase = (state) => isProjectionMissing(state) ? 'missing'
			: isEmptyBoard(state) ? 'empty' : 'ready';

		const toBoardView = (state) => {
			const phase = toPhase(state);
			return {
				phase,
				summary: phase === 'missing' ? { total: 0, active: 0, activeLimit: ACTIVE_LIMIT } : toSummary(state),
				columns: phase === 'missing' ? [] : toColumns(state),
			};
		};

        const h = react.createElement;
        const MAX_DESCRIPTION_LENGTH = 8192; // Server constant; enforced again by the domain/API.
        const PANEL_ID = 'task-board';
        const COLORS = {
            shell: 'transparent', panel: 'var(--dsw-alias-fill-l1, var(--color-background-primary, Canvas))',
            border: 'var(--dsw-alias-border-l3, var(--color-border-tertiary, GrayText))',
            text: 'var(--dsw-alias-label-primary, var(--color-text-primary, CanvasText))',
            dim: 'var(--dsw-alias-label-secondary, var(--color-text-secondary, GrayText))',
            warn: 'var(--dsw-alias-state-error-primary, var(--color-text-danger, #b45309))',
        };
        const S = {
            page: { width: '100%', minWidth: 0, color: COLORS.text, font: '13px/1.6 system-ui, sans-serif', overflowWrap: 'anywhere' },
            header: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 },
            title: { fontSize: 15, fontWeight: 500, margin: 0, marginRight: 'auto' },
            counter: { color: COLORS.dim, fontSize: 12 },
            strip: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 12, alignItems: 'start', minWidth: 0 },
            column: { minWidth: 0, border: '0.5px solid ' + COLORS.border, borderRadius: 8, padding: 12 },
            columnHead: { display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline', marginBottom: 10 },
            card: { minWidth: 0, padding: '12px 0', borderTop: '0.5px solid ' + COLORS.border },
            cardButton: { display: 'block', textAlign: 'left', width: '100%', minWidth: 0, border: 0, background: 'transparent', color: 'inherit', padding: 0, cursor: 'pointer', font: 'inherit', overflowWrap: 'anywhere' },
            meta: { display: 'flex', gap: 8, flexWrap: 'wrap', color: COLORS.dim, fontSize: 12, marginTop: 4 },
            row: { display: 'flex', alignItems: 'end', flexWrap: 'wrap', gap: 8, margin: '12px 0' },
            field: { display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0, flex: '1 1 160px' },
            input: { boxSizing: 'border-box', width: '100%', minWidth: 0, color: COLORS.text, background: 'transparent', border: '0.5px solid ' + COLORS.border, borderRadius: 4, padding: '6px 8px', font: 'inherit' },
            button: { padding: '6px 10px', color: 'inherit', background: 'transparent', border: '0.5px solid ' + COLORS.border, borderRadius: 4, cursor: 'pointer', font: 'inherit' },
            notice: { padding: '8px 0', margin: '8px 0', fontSize: 12, color: COLORS.dim },
            details: { position: 'fixed', zIndex: 50, top: 100, right: 16, bottom: 16, width: 'min(680px, calc(100vw - 32px))', boxSizing: 'border-box', minWidth: 0, padding: 20, overflow: 'auto', overscrollBehavior: 'contain', color: COLORS.text, background: COLORS.panel, border: '1px solid ' + COLORS.border, borderRadius: 8, fontSize: 13 },
            frame: { padding: '20px 0', color: COLORS.dim },
        };
        const GROUPS = [
            { id: 'next', label: '待推进', statuses: ['backlog', 'todo'] },
            { id: 'active', label: '进行中', statuses: ['in_progress', 'blocked'] },
            { id: 'review', label: '待验收', statuses: ['review'] },
        ];
        const ACTION_LABELS = { backlog: '移至待梳理', todo: '移至待办', in_progress: '开始推进', blocked: '标记阻塞', review: '提交验收', done: '验收通过', cancelled: '取消任务' };
        const PRIORITY_LABELS = { low: '较低', normal: '普通', high: '较高', urgent: '紧急' };
        const ERROR_LABELS = {
            VERSION_CONFLICT: '任务已被其他操作更新，请核对最新版本后再操作。',
            STATUS_UNDO_NOT_AVAILABLE: '任务已有后续变化，不能直接撤销；请查看状态历史后按当前状态重新安排。',
            ILLEGAL_TRANSITION: '当前状态不能直接这样变更，请选择可用的下一步。',
            ACTIVE_LIMIT: '进行中的任务已达到上限，请先收尾或暂停现有工作。',
            WIP_LIMIT: '这一阶段的任务已达上限，请先处理现有任务。',
            DEPENDENCY_BLOCKED: '依赖任务尚未结束，暂时不能开始。',
            DEPENDENCY_CYCLE: '任务依赖形成循环，请先调整依赖。',
            TASK_NOT_FOUND: '任务已不存在，请刷新任务列表。',
            INVALID_FIELD: '输入不符合要求，请检查任务标题等字段。',
            UNKNOWN_STATUS: '无法识别这个任务状态，请刷新后再试。',
            TURN_REQUIRED: '此操作需要有效执行上下文，不能代替 Agent 执行。',
            UNAUTHORIZED: '连接认证已失效，请重新连接 DSH。',
            AUTH_REQUIRED: '当前连接需要认证，请重新连接 DSH 后再操作。',
            AUTH_UNAVAILABLE: '连接认证服务暂不可用，请稍后重新连接 DSH。',
            FORBIDDEN: '当前连接没有操作权限，请从已认证的 DSH 页面重新连接后核对。',
            BOARD_IO: '任务暂时无法读取或保存，请重试读取；若持续失败，请检查任务存储服务。',
            BOARD_FILE_CORRUPT: '任务文件未通过校验，已暂停操作。请检查可用备份并恢复，不会自动重建空板。',
            BOARD_LOCK_BUSY: '其他操作正在写入任务，请稍后刷新，核对数据后再操作。',
            ORIGIN_REJECTED: '请求来源不被接受，请从当前 DSH 页面操作。',
            NETWORK_ERROR: '暂时无法读取任务，请检查连接后重试。',
            READ_TIMEOUT: '读取任务超时，请重试。',
            INVALID_RESPONSE: '任务数据格式不正确，已保留上次可用数据。',
        };
        const describeError = code => ERROR_LABELS[code] ?? '操作未完成，请刷新任务并核对数据；若持续失败，请检查 DSH 连接与任务服务。';
        const transitionsFor = (doc, status) => {
            const values = doc?.ui?.transitions?.[status];
            return Array.isArray(values) ? values.filter(value => typeof value === 'string') : [];
        };
        function mutationRequest(action, args) {
            if (!['create', 'move', 'update', 'cancel', 'undo'].includes(action)) throw Object.assign(new Error('INVALID_FIELD'), { code: 'INVALID_FIELD' });
            if (action !== 'create' && (!Number.isSafeInteger(args?.expectedVersion) || args.expectedVersion < 1)) throw Object.assign(new Error('VERSION_CONFLICT'), { code: 'VERSION_CONFLICT' });
            return { action, args };
        }
        function acknowledgeSelection(selected, editTitle, result) {
            const task = result?.payload;
            if (result?.ok !== true || result.unknown || result.error || !selected || task?.id !== selected.id || !Number.isSafeInteger(task.version) || task.version < 1 || task.version < selected.version) return { selected, editTitle };
            return { selected: { ...selected, version: task.version }, editTitle: typeof task.title === 'string' ? task.title : editTitle };
        }
        function createBoardClient(options = {}) {
            const fetcher = options.fetchImpl ?? globalThis.fetch;
            const EventStream = options.EventSourceImpl ?? globalThis.EventSource;
            const timeoutMs = options.timeoutMs ?? 8000;
            const pollMs = options.pollMs ?? 10000;
            let state = { doc: null, loading: true, error: '', errorCode: '', notice: '', busy: false, uncertain: false };
            let disposed = false, started = false, poll = null, stream = null, requestId = 0, appliedRequest = 0;
            const listeners = new Set(), requests = new Set();
            const publish = patch => {
                if (disposed) return;
                state = { ...state, ...patch };
                for (const listener of listeners) listener(state);
            };
            async function request(url, init = {}) {
                const controller = new AbortController();
                requests.add(controller);
                let timeout, rejectAbort;
                const abort = new Promise((_, reject) => { rejectAbort = () => reject(Object.assign(new Error('CANCELLED'), { code: 'CANCELLED' })); controller.signal.addEventListener('abort', rejectAbort, { once: true }); });
                const deadline = new Promise((_, reject) => {
                    timeout = setTimeout(() => { reject(Object.assign(new Error('READ_TIMEOUT'), { code: 'READ_TIMEOUT' })); controller.abort(); }, timeoutMs);
                });
                try {
                    return await Promise.race([Promise.resolve().then(async () => {
                        const response = await fetcher(url, { ...init, credentials: 'same-origin', signal: controller.signal });
                        const data = await response.json();
                        return { response, data };
                    }), deadline, abort]);
                } finally { clearTimeout(timeout); controller.signal.removeEventListener('abort', rejectAbort); requests.delete(controller); }
            }
            async function load() {
                if (disposed) return null;
                const id = ++requestId;
                if (!state.doc) publish({ loading: true });
                try {
                    const { response, data } = await request('/api/task-board/board');
                    if (disposed) return null;
                    if (!response.ok) throw Object.assign(new Error('NETWORK_ERROR'), { code: data?.error?.code ?? (response.status === 401 ? 'UNAUTHORIZED' : 'NETWORK_ERROR') });
                    if (!data || !Array.isArray(data.tasks) || !Array.isArray(data.board?.columns) || !Number.isSafeInteger(data.revision) || data.revision < 0) throw Object.assign(new Error('INVALID_RESPONSE'), { code: 'INVALID_RESPONSE' });
                    if (state.doc && (data.revision < state.doc.revision || (data.revision === state.doc.revision && id < appliedRequest))) return state.doc;
                    appliedRequest = Math.max(appliedRequest, id);
                    publish({ doc: data, loading: false, error: '', errorCode: '' });
                    return data;
                } catch (error) {
                    if (!disposed && id >= appliedRequest) publish({ loading: false, error: describeError(error.code ?? 'NETWORK_ERROR'), errorCode: error.code ?? 'NETWORK_ERROR' });
                    return null;
                }
            }
            async function mutate(action, args) {
                if (disposed || state.busy || state.uncertain || state.error) return { ok: false, blocked: true };
                let payload;
                try { payload = mutationRequest(action, args); } catch (error) { publish({ notice: describeError(error.code) }); return { ok: false, error: { code: error.code } }; }
                publish({ busy: true, notice: '' });
                try {
                    const { response, data } = await request('/api/task-board/action', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
                    if (disposed) return { ok: false, unknown: true };
                    if (data?.ok === false && typeof data.error?.code === 'string') {
                        await load();
                        publish({ notice: describeError(data.error.code), busy: false });
                        return data;
                    }
                    if (!response.ok || data?.ok !== true) throw new Error('UNKNOWN_MUTATION_RESPONSE');
                    await load();
                    publish({ busy: false, notice: action === 'create' ? '任务已创建。' : '任务已更新。' });
                    return data;
                } catch {
                    if (disposed) return { ok: false, unknown: true };
                    publish({ uncertain: true, notice: '操作结果尚未确认，正在重新读取对账；不会自动重试。' });
                    await load();
                    publish({ busy: false, notice: '已尝试重新读取。请核对是否生效后继续；系统不会自动重试刚才的操作。' });
                    return { ok: false, unknown: true };
                }
            }
            return {
                getSnapshot: () => state,
                subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
                load, mutate,
                acknowledge() { if (state.doc && !state.error && !state.busy) publish({ uncertain: false, notice: '已核对当前数据，可以继续操作。' }); },
                start() {
                    if (started || disposed) return;
                    started = true; void load();
                    poll = setInterval(() => { if (!requests.size && !state.busy) void load(); }, pollMs);
                    try { if (EventStream) { stream = new EventStream('/api/task-board/watch'); stream.addEventListener('revision', () => { if (!state.busy) void load(); }); } } catch { /* Poll remains the read fallback. */ }
                },
                dispose() { disposed = true; clearInterval(poll); try { stream?.close(); } catch {} for (const controller of requests) controller.abort(); listeners.clear(); },
            };
        }
        const button = (label, props = {}) => h('button', { type: 'button', style: S.button, ...props }, label);
        const detailId = id => 'task-details-'+encodeURIComponent(id);
        const titleId = id => 'task-title-'+encodeURIComponent(id);
        function openTaskDelivery(taskId, target = window) {
            if (typeof taskId !== 'string' || !taskId || taskId.length > 512 || /[\x00-\x1f]/.test(taskId) || typeof target?.dispatchEvent !== 'function') return false;
            const Event = target.CustomEvent ?? globalThis.CustomEvent;
            if (typeof Event !== 'function') return false;
            target.dispatchEvent(new Event('dsh-development-task-open', { detail: { taskId } }));return true;
        }
        function createTaskContextClient({fetchImpl=globalThis.fetch,timeoutMs=8000}={}) {
            let state={taskId:null,phase:'idle',context:null},sequence=0,controller=null,disposed=false;
            const listeners=new Set(),publish=patch=>{if(!disposed){state={...state,...patch};for(const fn of listeners)fn(state);}};
            return {
                getSnapshot:()=>state,subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},
                async select(taskId) {
                    const own=++sequence;controller?.abort();controller=new AbortController();const request=controller;
                    publish({taskId,phase:taskId?'loading':'idle',context:null});if(!taskId)return;
                    let timer;
                    try {
                        const loading=Promise.resolve().then(async()=>{const response=await fetchImpl('/api/development-cycle/task?task='+encodeURIComponent(taskId),{credentials:'same-origin',signal:request.signal});if(response.status===404)return {missing:true};if(!response.ok)throw Error('CONTEXT_UNAVAILABLE');return {data:await response.json()};});
                        const result=await Promise.race([loading,new Promise((_,reject)=>{timer=setTimeout(()=>{request.abort();reject(Error('TIMEOUT'));},timeoutMs);})]);
                        if(disposed||own!==sequence)return;
                        if(result.missing){publish({phase:'unlinked',context:null});return;}
                        const context=result.data?.context;
                        if(result.data?.ok!==true||context?.taskId!==taskId||context.source!=='development-cycle'||!['goal','scope','stopWhen'].every(key=>typeof context[key]==='string')||!['constraints','acceptance','budget','sessionIds'].every(key=>Array.isArray(context[key])&&context[key].every(x=>typeof x==='string'))||typeof context.hasDelivery!=='boolean')throw Error('CONTEXT_INVALID');
                        publish({phase:'ready',context});
                    }catch{if(!disposed&&own===sequence)publish({phase:'unavailable',context:null});}
                    finally{clearTimeout(timer);}
                },
                dispose(){disposed=true;sequence++;controller?.abort();listeners.clear();},
            };
        }
        function ProjectContextView(state, taskId) {
            if(state?.taskId!==taskId||state.phase==='loading')return h('p',{key:'project-context',role:'status'},'正在读取原项目要求…');
            if(state.phase!=='ready')return h('p',{key:'project-context',role:'status','data-task-context-state':state.phase},state.phase==='unlinked'?'此任务尚未关联开发迭代项目；板描述仍可独立使用。':'原项目要求暂不可用；板描述仍可查看和编辑，没有使用其他任务补位。');
            const c=state.context;
            return h('section',{key:'project-context','aria-label':'原项目要求（只读）','data-task-context':taskId},[
                h('h4',{key:'heading',style:{margin:'12px 0 6px'}},'原项目要求（只读）'),
                ...[['目标',c.goal],['范围',c.scope],['限制',c.constraints.join('\n')],['验收条件',c.acceptance.join('\n')],['停止条件',c.stopWhen],['预算',c.budget.join('\n')],['DSH会话',c.sessionIds.join('\n')]].map(([label,value])=>h('div',{key:label},[h('strong',{key:'label'},label),h('p',{key:'value',style:{whiteSpace:'pre-wrap',margin:'2px 0 8px'}},value||'原项目尚未记录')])),
                c.hasDelivery?button('查看交付',{key:'delivery','data-task-open-delivery':taskId,onClick:()=>openTaskDelivery(taskId)}):h('p',{key:'none'},'此任务尚无已登记交付。'),
            ]);
        }
        const DEFINITION_FIELDS = [
            ['scene', '具体遇到了什么', '谁在什么情况下，遇到了什么困难或影响？先写观察到的事。'],
            ['change', '希望有什么变化', '先描述想改善的结果，例如更容易找到下一步，再考虑做什么功能。'],
            ['check', '怎样确认改善', '到时看什么、试什么，才能知道这次有没有帮上忙？'],
            ['hypothesis', '原因猜测（可选，待验证）', '你怀疑是什么原因？也可以写还不知道，暂时保留多个可能。'],
        ];
        function buildProblemDefinition(source, values = {}) {
            const sections = DEFINITION_FIELDS.filter(([key]) => typeof values[key] === 'string' && values[key].trim())
                .map(([key, label]) => `${label}\n${values[key].trim()}`);
            if (!sections.length) return source;
            // Keep the original wording verbatim; this is an editable description,
            // not a verified diagnosis, task permission or a separate knowledge record.
            return [source, '问题梳理草稿\n' + sections.join('\n\n')].filter(Boolean).join('\n\n');
        }
        function ProblemDefinitionAssistant({description = '', disabled = false, onChange}) {
            const [draft, setDefinition] = react.useState(() => ({source:description, applied:null, values:{}}));
            const [notice, setNotice] = react.useState('');
            const answered = DEFINITION_FIELDS.filter(([key]) => draft.values[key]?.trim());
            const started = answered.length > 0 || draft.applied !== null;
            const source = started ? draft.source : description;
            const sourceChanged = started && description !== draft.source && description !== draft.applied;
            const text = buildProblemDefinition(source, draft.values);
            const remaining = DEFINITION_FIELDS.slice(0, 3).filter(([key]) => !draft.values[key]?.trim());
            const tooLong = text.length > MAX_DESCRIPTION_LENGTH;
            return h('details', {'data-problem-definition':true, style:{flexBasis:'100%',width:'100%',border:'0.5px solid '+COLORS.border,borderRadius:6,padding:12}}, [
                h('summary', {key:'summary',style:{cursor:'pointer',fontWeight:500}}, '把问题说清楚'),
                h('p', {key:'hint',style:S.notice}, '想法还模糊时，从这三个问题开始。只填现在知道的，可以先登记、以后再补。原描述会保留。'),
                ...DEFINITION_FIELDS.map(([key,label,hint]) => h('label', {key,style:{...S.field,margin:'10px 0'}}, [
                    h('span',{key:'label'},label),
                    h('span',{key:'hint',style:S.counter},hint),
                    h('textarea',{key:'input','aria-label':label,rows:2,maxLength:MAX_DESCRIPTION_LENGTH,value:draft.values[key]??'',disabled,style:{...S.input,resize:'vertical'},onChange:event=>{setDefinition(previous=>({...previous,source:started?previous.source:description,values:{...previous.values,[key]:event.target.value}}));setNotice('');}}),
                ])),
                sourceChanged ? h('div',{key:'changed',role:'status','data-definition-source-changed':true,style:S.notice},[
                    '任务描述已经改动，先保留当前内容，再重新梳理。',
                    button('以当前描述重新起草',{key:'reset',disabled,onClick:()=>{setDefinition({source:description,applied:null,values:{}});setNotice('已保留当前描述，请按需要重新填写。');}}),
                ]) : null,
                remaining.length ? h('p',{key:'remaining',style:S.counter,'data-definition-remaining':true},'还可以想一想：'+remaining.map(([,label])=>label).join('、')+'。这些提示不影响创建或保存任务。') : null,
                tooLong ? h('p',{key:'length',role:'alert'},'整理后的描述超过 8192 字符；请精简内容，原描述没有被截断或改写。') : null,
                answered.length ? h('details',{key:'preview','data-definition-preview':true},[
                    h('summary',{key:'title',style:{cursor:'pointer'}},'查看整理后的描述'),
                    h('pre',{key:'text',style:{whiteSpace:'pre-wrap',font:'inherit',overflowWrap:'anywhere'}},text),
                ]) : null,
                button('整理到描述草稿',{key:'apply',disabled:disabled||sourceChanged||tooLong||!answered.length,onClick:()=>{
                    if(disabled||sourceChanged||tooLong||!answered.length)return;
                    onChange?.(text);setDefinition(previous=>({...previous,applied:text}));setNotice('已整理到描述草稿；创建或保存任务后才会保留。原因猜测仍待验证。');
                }}),
                notice ? h('p',{key:'notice',role:'status',style:S.notice,'data-definition-notice':true},notice) : null,
            ]);
        }
        // Tab-scoped text drafts only. No microphone, provider setup, task writes or
        // execution calls live in this store. Original utterances remain verbatim.
        const CONVERSATION_FIELDS = [
            ['problem','问题与反馈'], ['result','期望结果'], ['scope','范围'],
            ['constraints','限制'], ['check','验收条件'], ['unknown','待核实'],
        ];
        const CONVERSATION_STORAGE_KEY = 'dsh-task-board:conversation-drafts:v1';
        function newConversationDraft(description = '', version = null) {
            return {baseDescription:description,baseVersion:version,editorDescription:description,applied:null,fields:Object.fromEntries(CONVERSATION_FIELDS.map(([key])=>[key,''])),utterances:[],input:'',revision:0,withdrawn:false};
        }
        function reviseConversationDraft(draft, original) {
            if (typeof original !== 'string' || !original.trim()) throw Error('EMPTY_TRANSCRIPT');
            if (original.length > MAX_DESCRIPTION_LENGTH || draft.utterances.length >= 60) throw Error('DRAFT_LIMIT');
            const next = {...draft,fields:{...draft.fields},utterances:[...draft.utterances,original],input:'',revision:draft.revision+1};
            const changes=[];
            if (/^(?:先别做(?:了)?(?:[，,]\s*(?:只是|仅[作做])举例)?|(?:只是|仅[作做])举例|撤回(?:(?:这个|本次|刚才的|当前)?(?:候选(?:任务)?|草稿|想法|建议|任务))?|不作为任务|取消这个想法)[。.!！]?\s*$/.test(original.trim())) {
                next.withdrawn=true;changes.push({kind:'withdrawn',text:'已撤回当前候选草稿；原任务及其他入口的执行状态未改变。'});
                return {draft:next,changes};
            }
            // Only explicit wording is classified. Questions, examples and guesses
            // stay unresolved; no inferred goal, deadline, acceptance or permission.
            let classified=false;
            for (const clause of original.split(/[。！？\n]/).filter(x=>x.trim())) {
                let key=null;
                if (/比如|例如|举例|可能|也许|是不是|是否|能不能|可不可以|要不要|如果|假如/.test(clause)||/[?？]/.test(original)) key='unknown';
                else if (/^\s*(问题|反馈|现象)\s*[:：]/.test(clause)) key='problem';
                else if (/希望|期望|想要|预期结果/.test(clause)) key='result';
                else if (/范围\s*[:：]|只改|只做|仅修改|仅限|不是.*只/.test(clause)) key='scope';
                else if (/验收\s*[:：]|怎样确认\s*[:：]|完成标准\s*[:：]/.test(clause)) key='check';
                else if (/待核实\s*[:：]|还不知道|尚不清楚|不确定/.test(clause)) key='unknown';
                else if (/限制\s*[:：]|不要|不能|不得|不允许/.test(clause)) key='constraints';
                if (!key) continue;
                classified=true;
                const value=clause.trim(),before=next.fields[key];
                next.fields[key] = key==='unknown'||key==='constraints' ? [before,value].filter(Boolean).join('\n') : value;
                changes.push({kind:key==='unknown'?'pending':before?'changed':'added',text:CONVERSATION_FIELDS.find(([k])=>k===key)[1]+'：'+value});
            }
            if (!classified) {
                next.fields.problem=[next.fields.problem,original].filter(Boolean).join('\n');
                changes.push({kind:draft.fields.problem?'changed':'added',text:'问题与反馈：'+original});
            }
            // Withdrawing a candidate is sticky. A subsequent sentence cannot grant
            // execution or silently restore a withdrawn proposal.
            return {draft:next,changes};
        }
        function buildConversationDescription(draft) {
            if (draft.withdrawn) return null;
            return [draft.baseDescription,'本次对话草稿（待确认，不授权执行）',
                ...CONVERSATION_FIELDS.filter(([key])=>draft.fields[key].trim()).map(([key,label])=>label+'\n'+draft.fields[key]),
                draft.utterances.length?'原话与更正（按输入顺序）\n'+draft.utterances.map((text,index)=>'['+(index+1)+'] '+text).join('\n\n'):''
            ].filter(Boolean).join('\n\n');
        }
        function createConversationDraftStore({storage,key=CONVERSATION_STORAGE_KEY}={}) {
            let memory={schemaVersion:1,drafts:{},changes:[],summaryCorrection:'',newTitle:''},storageNotice='',epoch=0,activeTarget=null,cleanupStorage=storage;
            const listeners=new Set();
            try {
                storage=storage??globalThis.sessionStorage;
                cleanupStorage=storage;
                const raw=storage?.getItem(key);
                if(raw){
                    const saved=JSON.parse(raw);
                    if(raw.length>250000||saved.schemaVersion!==1||!saved.drafts||Array.isArray(saved.drafts)||Object.keys(saved.drafts).length>30||!Array.isArray(saved.changes)||saved.changes.length>180||typeof saved.summaryCorrection!=='string'||typeof saved.newTitle!=='string')throw Error('INVALID_DRAFT_STORAGE');
                    for(const d of Object.values(saved.drafts))if(!d||typeof d.baseDescription!=='string'||typeof d.editorDescription!=='string'||!(d.baseVersion===null||Number.isSafeInteger(d.baseVersion)&&d.baseVersion>0)||!Number.isSafeInteger(d.revision)||d.revision<0||typeof d.input!=='string'||typeof d.withdrawn!=='boolean'||!(d.applied===null||typeof d.applied==='string')||!(d.lastSavedDescription===undefined||typeof d.lastSavedDescription==='string')||!Array.isArray(d.utterances)||d.utterances.length>60||d.utterances.some(x=>typeof x!=='string')||!d.fields||CONVERSATION_FIELDS.some(([k])=>typeof d.fields[k]!=='string'))throw Error('INVALID_DRAFT_STORAGE');
                    if(saved.changes.some(x=>!x||typeof x.target!=='string'||typeof x.text!=='string'||!['added','changed','withdrawn','pending','saved'].includes(x.kind)))throw Error('INVALID_DRAFT_STORAGE');
                    memory=saved;
                }
                if(!storage)storageNotice='浏览器暂存不可用，本次草稿只在页面内保留，刷新会丢失。';
            }catch{storage=null;storageNotice='无法读取浏览器草稿，未覆盖原存储；本次仅在页面内保留，刷新会丢失。';}
            let snapshot={...memory,storageNotice};
            const publish=(next,{committedSave=false}={})=>{
                const text=JSON.stringify(next);
                const overflow=text.length>250000||Object.keys(next.drafts).length>30||next.changes.length>180;
                if(overflow&&!committedSave)throw Error('DRAFT_LIMIT');
                memory=next;
                if(overflow)storageNotice='正式任务已保存；本页摘要超过暂存上限，最新摘要只在页面内保留，请核对正式任务并清理草稿。';
                else try{storage?.setItem(key,text);}catch{storageNotice='浏览器暂存失败，本次改动只在页面内保留，刷新可能丢失。';}
                snapshot={...memory,storageNotice};for(const fn of listeners)fn(snapshot);
            };
            const get=(id,description='',version=null)=>memory.drafts[id]??newConversationDraft(description,version);
            const put=(id,draft,changes=[])=>publish({...memory,drafts:{...memory.drafts,[id]:draft},changes:[...memory.changes,...changes.map(x=>({...x,target:id}))]});
            return {
                getSnapshot:()=>snapshot,subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},get,
                select(id){activeTarget=id;epoch++;},
                input(id,text,description,version){if(text.length>MAX_DESCRIPTION_LENGTH)throw Error('DRAFT_LIMIT');const d=get(id,description,version);put(id,{...d,input:text,revision:d.revision+1});},
                revise(id,description,version){const d=get(id,description,version);const next=reviseConversationDraft(d,d.input);put(id,next.draft,next.changes);},
                analyzed(id,original,suggestion,description,version){
                    const d=get(id,description,version);
                    if(typeof original!=='string'||!original.trim()||original.length>MAX_DESCRIPTION_LENGTH||d.utterances.length>=60)throw Error('DRAFT_LIMIT');
                    if(!suggestion||typeof suggestion.withdrawn!=='boolean'||CONVERSATION_FIELDS.some(([key])=>typeof suggestion.fields?.[key]!=='string'||suggestion.fields[key].length>MAX_DESCRIPTION_LENGTH))throw Error('INVALID_ANALYSIS');
                    const fields=Object.fromEntries(CONVERSATION_FIELDS.map(([key])=>[key,suggestion.fields[key]])),withdrawn=d.withdrawn||suggestion.withdrawn;
                    const changes=withdrawn?[{kind:'withdrawn',text:'已撤回当前候选草稿；正式任务及实际执行未改变。'}]:CONVERSATION_FIELDS.filter(([key])=>fields[key]!==d.fields[key]).map(([key,label])=>({kind:key==='unknown'?'pending':d.fields[key]?'changed':'added',text:label+'：'+(fields[key]||'未说明')}));
                    put(id,{...d,fields,withdrawn,input:'',utterances:[...d.utterances,original],revision:d.revision+1},changes);
                },
                edit(id,field,text,description,version){if(!CONVERSATION_FIELDS.some(([k])=>k===field)||text.length>MAX_DESCRIPTION_LENGTH)throw Error('DRAFT_LIMIT');const d=get(id,description,version),last=memory.changes.at(-1),change={target:id,kind:'changed',manualField:field,text:'手动更正 '+CONVERSATION_FIELDS.find(([k])=>k===field)[1]+'：'+(text||'未说明')};publish({...memory,drafts:{...memory.drafts,[id]:{...d,fields:{...d.fields,[field]:text},revision:d.revision+1}},changes:last?.target===id&&last.manualField===field?[...memory.changes.slice(0,-1),change]:[...memory.changes,change]});},
                editor(id,text){if(memory.drafts[id]){const d=get(id);put(id,{...d,editorDescription:text,revision:d.revision+1});}},
                apply(id,currentDescription){const d=get(id),text=buildConversationDescription(d);if(text===null)throw Error('WITHDRAWN_DRAFT');if(currentDescription!==d.editorDescription||(currentDescription!==d.baseDescription&&currentDescription!==d.applied))throw Error('DRAFT_CHANGED');if(text.length>MAX_DESCRIPTION_LENGTH)throw Error('DESCRIPTION_TOO_LONG');put(id,{...d,applied:text,editorDescription:text,revision:d.revision+1});return text;},
                rebase(id,description,version){if(!memory.drafts[id])return;const d=get(id);put(id,{...d,baseDescription:description,baseVersion:version,editorDescription:description,applied:null,revision:d.revision+1},[{kind:'pending',text:'已保留原话和整理字段，需与最新任务描述重新核对后再整理。'}]);},
                saved(id,task,submitted){const d=memory.drafts[id];if(!d)return;const target=task.id;const drafts={...memory.drafts};delete drafts[id];drafts[target]={...d,lastSavedDescription:task.description??'',baseVersion:task.version,editorDescription:d.editorDescription===submitted?(task.description??''):d.editorDescription,revision:d.revision+1};publish({...memory,drafts,newTitle:id==='new'?'':memory.newTitle,changes:[...memory.changes.map(x=>x.target===id?{...x,target}:x),{target,kind:'saved',text:'已通过原保存入口保存板任务 v'+task.version+'；本入口未派发执行。'}]},{committedSave:true});},
                clear(id){const drafts={...memory.drafts};delete drafts[id];epoch++;publish({...memory,drafts,changes:memory.changes.filter(x=>x.target!==id),newTitle:id==='new'?'':memory.newTitle});},
                clearAll(){epoch++;try{cleanupStorage?.removeItem(key);}catch{storageNotice='浏览器暂存删除失败，请在浏览器站点数据中删除。';}memory={schemaVersion:1,drafts:{},changes:[],summaryCorrection:'',newTitle:''};snapshot={...memory,storageNotice};for(const fn of listeners)fn(snapshot);},
                title(text){publish({...memory,newTitle:text});},
                correctSummary(text){if(text.length>MAX_DESCRIPTION_LENGTH)throw Error('DRAFT_LIMIT');publish({...memory,summaryCorrection:text});},
                // Adapter seam for an actual transcript source. A late result is
                // returned to its owner for explicit recovery, never inserted into B.
                capture(id,description,version){return {target:id,epoch,revision:get(id).revision,description,...(version===undefined?{}:{version})};},
                accept(ticket,text,currentDescription){if(ticket.target!==activeTarget||ticket.epoch!==epoch||ticket.revision!==get(ticket.target).revision||ticket.description!==currentDescription||get(ticket.target).input.trim())return {ok:false,pending:{target:ticket.target,text}};this.input(ticket.target,text,currentDescription,ticket.version??get(ticket.target).baseVersion);return {ok:true};},
            };
        }
        function reviseConversationTarget(store,target,description,version,onChange) {
            const before=store.get(target,description,version);
            store.revise(target,description,version);
            const next=store.get(target);
            if(next.withdrawn&&description===before.applied&&description!==before.lastSavedDescription){
                const original=before.lastSavedDescription??next.baseDescription;onChange?.(original);store.editor(target,original);
            }
        }
        // Uses the already mounted Host speech Remote. No prepare/configure or task API.
        function createConversationVoiceClient({store,target,version,getDescription,remote=()=>speechRemote,observe=observeSpeech,createRecording=()=>new Recording(()=>{}),encode=audioBase64,acceptProvider=p=>p.location==='host-local',revise=()=>store.revise(target,getDescription(),version)}={}) {
            let state={phase:'unavailable',notice:'当前任务板尚未连接本地语音服务；可继续使用文字。',pending:''},catalog=null,sequence=0,active=null,disposed=false;
            const listeners=new Set();
            const publish=patch=>{if(disposed)return;state={...state,...patch};for(const fn of listeners)fn(state);};
            const live=()=>['requesting','recording','transcribing'].includes(state.phase);
            const release=async operation=>{if(!operation)return;clearTimeout(operation.timer);operation.abort.abort();try{await operation.capture.dispose();}catch{/* Tracks are stopped before AudioContext.close(). */}};
            async function cancel(){sequence++;const previous=active;active=null;await release(previous);publish({phase:catalog?'ready':'unavailable',notice:'此次录音或转写已取消；任务和已有草稿未改动。',pending:''});}
            async function refresh(){
                if(disposed||live())return;
                const source=remote(),read=++sequence;catalog=null;
                if(!source){publish({phase:'unavailable',notice:'当前任务板尚未连接本地语音服务；可继续使用文字。'});return;}
                publish({phase:'checking',notice:'正在核对已有本地语音能力…'});
                try{
                    const result=await source.catalog();if(disposed||read!==sequence||source!==remote())return;
                    const value=result.ok?result.value:null,provider=value?.providers?.find(p=>p.id===value.selection?.providerId);
                    if(!provider||!acceptProvider(provider)){publish({phase:'unavailable',notice:'尚未核实获准使用的识别器；不会自动改用其他服务。'});return;}
                    if(!['ready','standby','waking'].includes(provider.preparation?.phase)){publish({phase:'unavailable',notice:'所选识别器尚未就绪（'+String(provider.preparation?.phase??'unknown')+'）；请先核对语音配置，文字输入仍可用。'});return;}
                    if(!(value.maxAudioBytes>0&&value.maxDurationSeconds>0)){publish({phase:'unavailable',notice:'语音限制尚未取得，暂不开始录音。'});return;}
                    catalog=value;publish({phase:'ready',provider,notice:(provider.location==='cloud'?'所选云端识别器已启用。':'本地识别器已就绪。')+'停止录音后只更新当前任务草稿，不保存正式任务或派发执行。'});
                }catch{if(!disposed&&read===sequence)publish({phase:'unavailable',notice:'暂时无法核对语音服务；请重试核对或使用文字。'});}
            }
            async function start(){
                if(disposed||live()||state.phase!=='ready'||!catalog)return false;
                const source=remote();if(!source){await refresh();return false;}
                const operation={capture:createRecording(),abort:new AbortController(),ticket:store.capture(target,getDescription(),version),source,catalog,sequence:++sequence};
                active=operation;publish({phase:'requesting',notice:'请在浏览器中允许本次麦克风访问；可随时取消。',pending:''});
                try{
                    await operation.capture.start(()=>{if(active===operation)void cancel().then(()=>publish({notice:'录音已中断，请重新开始或使用文字。'}));});
                    if(disposed||active!==operation){await release(operation);return false;}
                    publish({phase:'recording',notice:'正在录音；停止后转写到这项任务草稿。'});
                    operation.timer=setTimeout(()=>{if(active===operation)void stop();},Math.ceil(catalog.maxDurationSeconds*1000));
                    return true;
                }catch(error){
                    if(active===operation){active=null;await release(operation);publish({phase:'ready',notice:error?.kind==='permission'?'麦克风权限未获允许；已有内容保留，可继续使用文字。':'未能开始录音；已有内容保留，请重试或使用文字。'});}
                    return false;
                }
            }
            async function stop(){
                const operation=active;if(!operation||state.phase!=='recording')return false;
                clearTimeout(operation.timer);publish({phase:'transcribing',notice:'录音已停止，正在由所选识别器转写…'});
                try{
                    const bytes=await operation.capture.stop(operation.catalog.maxDurationSeconds);
                    if(disposed||active!==operation||operation.source!==remote())return false;
                    if(bytes.byteLength>operation.catalog.maxAudioBytes)throw Error('AUDIO_LIMIT');
                    const result=await operation.source.transcribe({audioBase64:encode(bytes),...operation.catalog.selection},operation.abort.signal);
                    if(disposed||active!==operation||operation.source!==remote())return false;
                    if(!result.ok||typeof result.value?.text!=='string'||!result.value.text.trim())throw Error('TRANSCRIPTION_FAILED');
                    const raw=result.value.text,accepted=store.accept(operation.ticket,raw,getDescription());
                    if(!accepted.ok){publish({phase:'ready',notice:'原话框有未加入的文字，或任务归属/草稿已变化；此次转写未覆盖当前内容，请核对下方文字。',pending:raw});return false;}
                    revise();
                    publish({phase:'ready',notice:'转写已进入这项任务的可编辑草稿；原保存入口仍需你明确操作。',pending:''});return true;
                }catch{
                    if(!disposed&&active===operation)publish({phase:'ready',notice:'此次录音未能完成转写或草稿整理；已有内容保留，可使用文字重试。'});
                    return false;
                }finally{if(active===operation){active=null;await release(operation);}}
            }
            const unobserve=observe(()=>{if(active)void cancel().then(refresh);else void refresh();});
            return {getSnapshot:()=>state,subscribe(fn){listeners.add(fn);fn(state);return()=>listeners.delete(fn);},refresh,start,stop,cancel,
                async dispose(){if(disposed)return;disposed=true;unobserve();sequence++;const previous=active;active=null;await release(previous);listeners.clear();}};
        }
        function ConversationVoiceInput({store,target,version,description,disabled,onChange}) {
            const descriptionRef=react.useRef(description);descriptionRef.current=description;
            const changeRef=react.useRef(onChange);changeRef.current=onChange;
            const client=react.useRef(null),[state,setState]=react.useState({phase:'unavailable',notice:'正在核对本地语音入口…',pending:''});
            react.useEffect(()=>{
                const active=createConversationVoiceClient({store,target,version,getDescription:()=>descriptionRef.current,revise:()=>reviseConversationTarget(store,target,descriptionRef.current,version,text=>changeRef.current?.(text))});client.current=active;
                const off=active.subscribe(setState);void active.refresh();
                const hide=()=>{if(globalThis.document?.hidden)void active.cancel();};
                const escape=event=>{if(event.key==='Escape')void active.cancel();};
                globalThis.document?.addEventListener('visibilitychange',hide);globalThis.window?.addEventListener?.('keydown',escape);
                return()=>{off();void active.dispose();if(client.current===active)client.current=null;globalThis.document?.removeEventListener('visibilitychange',hide);globalThis.window?.removeEventListener?.('keydown',escape);};
            },[store,target,version]);
            react.useEffect(()=>{if(disabled)void client.current?.cancel();},[disabled]);
            const busy=['requesting','recording','transcribing'].includes(state.phase);
            return h('section',{'data-task-voice':state.phase,'aria-label':'本地语音输入'},[
                h('p',{key:'state',role:'status','data-voice-unavailable':state.phase==='unavailable'||undefined,style:S.notice},state.notice),
                h('p',{key:'privacy',style:S.counter},'你点击后才采集。音频经现有认证连接发送到当前 DSH Host 的本地识别器，仅用于本次转写；本入口不保存录音，不使用云端识别。'),
                button(state.phase==='recording'?'停止并转写到当前草稿':'开始语音输入',{key:'record','data-task-voice-record':true,disabled:disabled||(!['ready','recording'].includes(state.phase)),onClick:()=>{void(state.phase==='recording'?client.current?.stop():client.current?.start());}}),
                busy?button('取消此次录音或转写',{key:'cancel',onClick:()=>{void client.current?.cancel();}}):button('重新核对语音能力',{key:'refresh',disabled:state.phase==='checking',onClick:()=>{void client.current?.refresh();}}),
                state.pending?h('label',{key:'pending',style:S.field},['此次转写（尚未应用）',h('textarea',{'aria-label':'此次转写（尚未应用）',readOnly:true,value:state.pending,rows:3,style:S.input})]):null,
            ]);
        }
        function ConversationDraftAssistant({target,version=null,description='',disabled=false,store,onChange}) {
            const [notice,setNotice]=react.useState('');
            const draft=store.get(target,description,version),text=buildConversationDescription(draft);
            const conflict=description!==draft.editorDescription||(description!==draft.baseDescription&&description!==draft.applied);
            const run=fn=>{try{fn();setNotice('');}catch(e){setNotice(({EMPTY_TRANSCRIPT:'请先补充文字。',DRAFT_LIMIT:'本页草稿已达暂存上限，请先保存需要的内容，再删除本页草稿。',DRAFT_CHANGED:'描述已改动，请先核对当前描述。',WITHDRAWN_DRAFT:'候选已撤回，不会放入描述。',DESCRIPTION_TOO_LONG:'整理后超过8192字，请精简后再整理，不会截断。'})[e.message]??'草稿未更新，请保留文字后重试。');}};
            return h('details',{'data-conversation-draft':target,style:{flexBasis:'100%',width:'100%',border:'0.5px solid '+COLORS.border,borderRadius:6,padding:12}},[
                h('summary',{key:'head',style:{cursor:'pointer',fontWeight:500}},'语音 / 对话任务草稿'),
                h('p',{key:'target',style:S.counter},'归属：'+(target==='new'?'未提交的新任务':target)+'。补充和更正留在同一草稿；换任务请先选择对应卡片。'),
                h(ConversationVoiceInput,{key:'voice',store,target,version,description,disabled,onChange}),
                h('p',{key:'storage',role:'status',style:S.counter},store.getSnapshot().storageNotice||'对话草稿和摘要仅在本标签页暂存，刷新可恢复，可随时删除。浏览器恢复标签页时可能恢复；详细保存方式见“本次对话改变了什么”。'),
                h('label',{key:'input',style:S.field},['本次原话或更正',h('textarea',{'aria-label':'本次原话或更正',rows:3,maxLength:MAX_DESCRIPTION_LENGTH,value:draft.input,disabled,style:S.input,onChange:e=>run(()=>store.input(target,e.target.value,description,version))})]),
                button('加入 / 修正此草稿',{key:'revise',disabled:disabled||!draft.input.trim(),onClick:()=>run(()=>reviseConversationTarget(store,target,description,version,onChange))}),
                h('p',{key:'rule',style:S.counter},'只按明确说出的内容整理。举例、疑问和猜测放入待核实；未说明的事实和验收条件保持空白。'),
                draft.withdrawn?h('p',{key:'withdrawn',role:'status','data-draft-withdrawn':true},'本候选草稿已撤回。正式任务和实际执行未被取消；如要重起，先保留需要的文字，再删除此草稿。'):null,
                ...CONVERSATION_FIELDS.map(([key,label])=>h('label',{key,style:{...S.field,margin:'8px 0'}},[label,h('textarea',{'aria-label':'草稿'+label,placeholder:'未说明',rows:2,value:draft.fields[key],maxLength:MAX_DESCRIPTION_LENGTH,disabled:disabled||draft.withdrawn,style:S.input,onChange:e=>run(()=>store.edit(target,key,e.target.value,description,version))})])),
                draft.utterances.length?h('details',{key:'original'},[h('summary',{key:'head'},'原话与更正（'+draft.utterances.length+'）'),h('pre',{key:'body',style:{whiteSpace:'pre-wrap'}},draft.utterances.map((x,i)=>'['+(i+1)+'] '+x).join('\n\n'))]):null,
                conflict?h('p',{key:'conflict',role:'alert'},'当前描述与此草稿不一致。请先核对任务版本和文字，草稿不会覆盖它。'):null,
                conflict?button('保留当前描述并重新核对草稿',{key:'rebase',disabled,onClick:()=>run(()=>store.rebase(target,description,version))}):null,
                text&&text.length>MAX_DESCRIPTION_LENGTH?h('p',{key:'length',role:'alert'},'整理后的描述超过8192字，请精简后再整理，不会截断。'):null,
                button('整理对话到描述草稿',{key:'apply',disabled:disabled||draft.withdrawn||!draft.utterances.length||conflict||text.length>MAX_DESCRIPTION_LENGTH,onClick:()=>run(()=>onChange(store.apply(target,description)))}),
                button('删除此对话草稿',{key:'clear',onClick:()=>run(()=>{if(draft.applied!==null&&description===draft.applied&&description!==draft.lastSavedDescription)onChange(draft.lastSavedDescription??draft.baseDescription);store.clear(target);})}),
                h('p',{key:'boundary',style:S.counter},'整理后仍需点击原来的创建 / 保存按钮。草稿、保存任务与执行分别处理；本入口不派发 Agent。'),
                notice?h('p',{key:'notice',role:'alert'},notice):null,
            ]);
        }
        function ConversationChanges({store,snapshot,onClear}) {
            const labels={added:'新增',changed:'改变',withdrawn:'撤回',pending:'待核实',saved:'实际保存'};
            return h('details',{'data-conversation-changes':true,style:{margin:'12px 0'}},[
                h('summary',{key:'head'},'本次对话改变了什么（'+snapshot.changes.length+'）'),
                h('p',{key:'boundary',style:S.counter},'按发生顺序记录新增与更正，当前内容以对应草稿为准。本入口派发执行：0。其他入口的实际执行状态未查询。摘要可更正，不产生执行授权。'),
                ...Object.entries(labels).map(([kind,label])=>h('div',{key:kind},[h('strong',{key:'label'},label),h('ul',{key:'list'},snapshot.changes.filter(x=>x.kind===kind).map((x,i)=>h('li',{key:i,style:{whiteSpace:'pre-wrap'}},'['+(x.target==='new'?'未提交新任务':x.target)+'] '+x.text)))])),
                h('label',{key:'correction',style:S.field},['摘要补充 / 更正',h('textarea',{'aria-label':'摘要补充 / 更正',rows:2,value:snapshot.summaryCorrection,maxLength:MAX_DESCRIPTION_LENGTH,style:S.input,onChange:e=>store.correctSummary(e.target.value)})]),
                h('p',{key:'storage',style:S.counter},snapshot.storageNotice||'文字草稿和摘要保留在本标签页的 sessionStorage；刷新可恢复，关闭标签页通常清除，浏览器恢复标签页时可能恢复。可随时删除；不保存录音。'),
                button('删除本页全部对话草稿和摘要',{key:'clear',onClick:()=>{onClear?.();store.clearAll();}}),
            ]);
        }
        function CardView(card, options = {}) {
            const selected = options.selected?.id === card.id;
            const stale = selected && options.selected.version !== card.version;
            return h('article', { key: card.id, style: S.card, 'data-task': card.id }, [
                h('button', { key: 'open', id:titleId(card.id), type: 'button', style: S.cardButton, 'aria-label': `查看任务：${card.title}`, 'aria-expanded': selected, 'aria-controls':detailId(card.id), onClick: () => options.onSelect?.(card) }, [
                    h('span', { key: 'title', style: { display: 'block', fontWeight: 500 } }, card.title),
                    h('span', { key: 'meta', style: S.meta }, [
                        h('span', { key: 'status', 'data-task-status': card.status, style: card.status === 'blocked' ? { color: COLORS.warn } : undefined }, STATUS_LABELS[card.status] ?? card.status),
                        h('span', { key: 'owner' }, card.assignee || '未分配'),
                        ['high', 'urgent'].includes(card.priority) ? h('span', { key: 'priority' }, PRIORITY_LABELS[card.priority]) : null,
                    ]),
                ]),
                selected ? h('section', { key: 'details', id:detailId(card.id), role:'region', tabIndex:-1, style: S.details, 'data-task-details': card.id, 'aria-labelledby':titleId(card.id), onKeyDown:event=>{if(event.key==='Escape'){event.preventDefault();options.onClose?.(card.id);}} }, [
                    button('关闭详情',{key:'close','aria-label':'关闭任务详情',onClick:()=>options.onClose?.(card.id)}),
                    h('p', { key: 'identity', style: { color: COLORS.dim, margin: '0 0 8px' } }, `${card.id} · v${card.version}`),
                    h('h4',{key:'desc-title',style:{margin:'8px 0 4px'}},'板任务描述'),
                    h('p',{key:'description','data-task-description':card.id,style:{whiteSpace:'pre-wrap'}},card.description?.trim()?card.description:'未填写描述'),
                    ProjectContextView(options.context??{taskId:card.id,phase:'unavailable'},card.id),
                    card.dependsOn.length ? h('p', { key: 'deps' }, `依赖：${card.dependsOn.join('、')}`) : null,
                    stale ? h('div', { key: 'stale', role: 'status' }, ['任务已更新，请先重新打开最新版本。对话原话会保留，请重新核对描述。', button('使用最新版本', { key: 'refresh', onClick: () => options.onSelect?.(card,true) })]) : null,
                    h('form', { key: 'edit', onSubmit: event => { event.preventDefault(); if (options.editTitle?.trim()) options.onAction?.('update', { id: card.id, expectedVersion: options.selected.version, patch: { title: options.editTitle.trim(), description:options.editDescription??card.description??'' } }); }, style: S.row }, [
                        h('label', { key: 'label', style: S.field }, ['修改任务标题', h('input', { key: 'input', 'aria-label': '修改任务标题', value: options.editTitle ?? card.title, required: true, maxLength: 500, style: S.input, disabled: options.disabled || stale, onChange: event => options.onEditTitle?.(event.target.value) })]),
                        h('label',{key:'description',style:{...S.field,flexBasis:'100%'}},['修改板任务描述',h('textarea',{'aria-label':'修改板任务描述',rows:5,maxLength:MAX_DESCRIPTION_LENGTH,value:options.editDescription??card.description??'',style:{...S.input,resize:'vertical'},disabled:options.disabled||stale,onChange:event=>options.onEditDescription?.(event.target.value)})]),
                        h(ProblemDefinitionAssistant,{key:'definition-'+card.id+'-'+options.selected.version,description:options.editDescription??card.description??'',disabled:options.disabled||stale,onChange:options.onEditDescription}),
                        options.draftStore?h(ConversationDraftAssistant,{key:'conversation-'+card.id,target:card.id,version:options.selected.version,description:options.editDescription??card.description??'',disabled:options.disabled||stale,store:options.draftStore,onChange:options.onEditDescription}):null,
                        h('p',{key:'boundary',style:S.counter},'板描述用于补充任务说明，不会修改原项目目标、验收要求或授权。'),
                        button('保存任务信息', { key: 'save', type: 'submit', disabled: options.disabled || stale || !options.editTitle?.trim() }),
                    ]),
                    h('details',{key:'status-history','data-task-status-history':true},[
                        h('summary',{key:'summary'},'状态历史（'+(card.statusHistory?.length??0)+'）'),
                        h('p',{key:'scope',style:S.meta},'只展示已记录的状态变更；启用前的历史未补写。更正保留原记录。'),
                        ...(card.statusHistory??[]).slice().reverse().map(entry=>h('div',{key:entry.id,style:S.card},[
                            h('p',{key:'state'},(entry.from?(STATUS_LABELS[entry.from.status]??entry.from.status)+' → ':'创建为 ')+(STATUS_LABELS[entry.to.status]??entry.to.status)+(entry.kind==='undo'?' · 更正':'')),
                            h('p',{key:'meta',style:S.meta},entry.at+' · '+entry.actor+' · v'+(entry.from?.version??'初始')+' → v'+entry.to.version),
                            entry===card.statusHistory?.at(-1)&&entry.kind==='transition'?button('撤销这次状态变更',{key:'undo',disabled:options.disabled||stale||entry.to.version!==card.version,onClick:()=>options.onAction?.('undo',{id:card.id,expectedVersion:options.selected.version,changeId:entry.id})}):null,
                        ])),
                    ]),
                    h('div', { key: 'moves', style: S.row, 'aria-label': '可用状态操作' }, transitionsFor(options.doc, card.status).map(status => button(ACTION_LABELS[status] ?? status, {
                        key: status, disabled: options.disabled || stale, 'data-task-action': status,
                        onClick: () => options.onAction?.(status === 'cancelled' ? 'cancel' : 'move', { id: card.id, expectedVersion: options.selected.version, ...(status === 'cancelled' ? {} : { toStatus: status }) }),
                    }))),
                    !options.doc?.ui?.transitions ? h('p', { key: 'no-policy', style: { color: COLORS.dim } }, '未取得可用状态，请刷新后再操作。') : null,
                ]) : null,
            ]);
        }
        function ColumnView(column, options = {}) {
            return h('section', { key: column.id, style: S.column, 'data-column': column.id, 'data-count': column.cards.length, 'aria-label': column.label }, [
                h('header', { key: 'header', style: S.columnHead }, [h('h3', { key: 'title', style: { fontSize: 14, fontWeight: 500, margin: 0 } }, column.label), h('span', { key: 'count', style: S.counter }, String(column.cards.length))]),
                ...(column.cards.length ? column.cards.map(card => CardView(card, options)) : [h('p', { key: 'empty', style: S.counter }, '暂无任务')]),
            ]);
        }
        function renderBoard(view, options = {}) {
            if (view.phase === 'missing') return h('div', { style: S.frame, 'data-phase': 'missing', 'data-task-board-panel': 'missing' }, '看板数据不可用，请重试。');
            const cards = view.columns.flatMap(column => column.cards);
            const history = cards.filter(card => ['done', 'cancelled'].includes(card.status));
            return h('div', { style: S.page, 'data-phase': view.phase, 'data-task-board-panel': view.phase }, [
                h('div', { key: 'grid', style: S.strip }, GROUPS.map(group => ColumnView({ ...group, cards: cards.filter(card => group.statuses.includes(card.status)) }, options))),
                h('details', { key: 'history', 'data-task-history': true, style: { marginTop: 16 } }, [h('summary', { key: 'title', style: { cursor: 'pointer', color: COLORS.dim } }, `已结束（${history.length}）`), ...history.map(card => CardView(card, options))]),
            ]);
        }
        function BoardPanelView(doc, options = {}) {
            if (!doc) return h('div', { style: S.frame, 'data-task-board-panel': 'loading', 'data-phase': 'loading' }, '正在读取任务…');
            return renderBoard(toBoardView(doc), { ...options, doc });
        }
        function TaskBoardPanel() {
            const [draftStore]=react.useState(()=>createConversationDraftStore({key:CONVERSATION_STORAGE_KEY+':'+(globalThis.location?.pathname??'') }));
            const [draftSnapshot,setConversationSnapshot]=react.useState(()=>draftStore.getSnapshot());
            react.useEffect(()=>draftStore.subscribe(setConversationSnapshot),[draftStore]);
            const client = react.useRef(null);
            const [state, setState] = react.useState({ doc: null, loading: true, error: '', errorCode: '', notice: '', busy: false, uncertain: false });
            const [creating, setCreating] = react.useState(false);
            const [title, setTitle] = react.useState(()=>draftStore.getSnapshot().newTitle);
            const [description, setDescription] = react.useState(()=>draftStore.get('new').editorDescription);
            const [priority, setPriority] = react.useState('normal');
            const [selected, setSelected] = react.useState(null);
            const [editTitle, setEditTitle] = react.useState('');
            const [editDescription,setEditDescription]=react.useState('');
            const [context,setContext]=react.useState({taskId:null,phase:'idle',context:null});
            const contextClient=react.useRef(null);
            const selectionState = react.useRef(null);
            selectionState.current = { selected, editTitle, editDescription };
            react.useEffect(()=>{const active=createTaskContextClient();contextClient.current=active;const off=active.subscribe(setContext);return()=>{off();active.dispose();if(contextClient.current===active)contextClient.current=null;};},[]);
            react.useEffect(()=>{void contextClient.current?.select(selected?.id??null);if(selected)globalThis.document?.getElementById(detailId(selected.id))?.focus();},[selected?.id]);
            react.useEffect(() => {
                const active = createBoardClient();
                client.current = active;
                const off = active.subscribe(setState);
                active.start();
                return () => { off(); active.dispose(); if (client.current === active) client.current = null; };
            }, []);
            const disabled = state.busy || state.uncertain || Boolean(state.error);
            const priorities = Array.isArray(state.doc?.ui?.priorities) ? state.doc.ui.priorities : [];
            const action = async (kind, args) => {
                const task=state.doc?.tasks.find(task=>task.id===args.id);
                const target=kind==='cancel'?'cancelled':kind==='undo'?task?.statusHistory?.at(-1)?.from?.status:args.toStatus??args.patch?.status;
                if(kind==='undo'||['done','cancelled'].includes(target)){
                    const title=kind==='undo'?'撤销这次状态变更':target==='done'?'确认标记完成':'确认取消任务';
                    const message=title+'？\n'+(task?.title??args.id)+'\n'+(STATUS_LABELS[task?.status]??task?.status)+' → '+(STATUS_LABELS[target]??target)+'\n状态记录会保留；撤销需版本仍匹配。状态改变不启动或停止 Agent，也不替代实际验收。';
                    if(typeof globalThis.confirm!=='function'||!globalThis.confirm(message))return {ok:false,cancelled:true};
                }

                const result = await (client.current?.mutate(kind, args) ?? { ok: false, blocked: true });
                if(result.ok===true&&!result.unknown&&result.payload?.id&&(kind==='create'||kind==='update'))draftStore.saved(kind==='create'?'new':args.id,result.payload,kind==='create'?args.description:args.patch?.description);
                const current = selectionState.current;
                const next = acknowledgeSelection(current.selected, current.editTitle, result);
                if (next.selected !== current.selected) { setSelected(next.selected); setEditTitle(next.editTitle);setEditDescription(typeof result.payload?.description==='string'?result.payload.description:current.editDescription); }
                return result;
            };
            const options = { doc: state.doc, selected, editTitle, editDescription, context, disabled,draftStore, onSelect: (card,latest=false) => { draftStore.select(card.id);if(latest)draftStore.rebase(card.id,card.description??'',card.version);const saved=draftStore.getSnapshot().drafts[card.id];setSelected({ id: card.id, version: saved?.baseVersion??card.version }); setEditTitle(card.title);setEditDescription(saved?.editorDescription??card.description??''); },onClose:id=>{draftStore.select(null);setSelected(null);globalThis.document?.getElementById(titleId(id))?.focus();}, onEditTitle: setEditTitle,onEditDescription:text=>{draftStore.editor(selected.id,text);setEditDescription(text);}, onAction: action };
            return h('section', { style: S.page, 'data-development-task-board': true, 'aria-label': '开发任务' }, [
                h('header', { key: 'header', style: S.header }, [h('h2', { key: 'title', style: S.title }, '开发任务'), state.doc ? h('span', { key: 'count', style: S.counter }, `${state.doc.tasks.filter(task => !['done', 'cancelled'].includes(task.status)).length} 项未结束`) : null, button('新建任务', { key: 'new', disabled: !state.doc || disabled, onClick: () => {draftStore.select(creating?null:'new');setCreating(!creating);}, 'aria-expanded': creating }), button('刷新任务', { key: 'reload', disabled: state.busy, onClick: () => {void client.current?.load();if(selected)void contextClient.current?.select(selected.id);} })]),
                h(ConversationChanges,{key:'changes',store:draftStore,snapshot:draftSnapshot,onClear:()=>{const original=draftStore.get('new');if(description===original.applied&&description!==original.lastSavedDescription)setDescription(original.lastSavedDescription??original.baseDescription);if(selected){const edit=draftStore.get(selected.id);if(editDescription===edit.applied&&editDescription!==edit.lastSavedDescription)setEditDescription(edit.lastSavedDescription??edit.baseDescription);}setTitle('');}}),
                state.error ? h('div', { key: 'error', role: 'alert', style: { ...S.notice, color: COLORS.warn }, 'data-task-error': state.errorCode }, [state.error, state.doc ? ' 当前显示的是上次成功读取的数据，可能已经过期。' : ' 没有可用数据，未显示空板。', button('重试读取', { key: 'retry', onClick: () => client.current?.load() })]) : null,
                state.notice ? h('div', { key: 'notice', role: 'status', style: S.notice, 'data-task-notice': true }, [state.notice, state.uncertain ? button('已核对，继续操作', { key: 'ack', disabled: Boolean(state.error) || state.busy, onClick: () => client.current?.acknowledge() }) : null]) : null,
                creating ? h('form', { key: 'create', style: S.row, 'aria-label': '新建任务表单', onSubmit: async event => { event.preventDefault(); if (!title.trim()) return; const result = await action('create', { title: title.trim(),description, ...(priority ? { priority } : {}) }); if (result.ok) { setTitle('');setDescription(''); setCreating(false); } } }, [
                    h('label', { key: 'title', style: S.field }, ['任务标题', h('input', { key: 'input', 'aria-label': '任务标题', value: title, required: true, maxLength: 500, style: S.input, disabled, onChange: event => {draftStore.title(event.target.value);setTitle(event.target.value);} })]),
                    h('label',{key:'description',style:{...S.field,flexBasis:'100%'}},['任务描述（可选）',h('textarea',{'aria-label':'任务描述',rows:4,maxLength:MAX_DESCRIPTION_LENGTH,value:description,style:{...S.input,resize:'vertical'},disabled,onChange:event=>{draftStore.editor('new',event.target.value);setDescription(event.target.value);}})]),
                    h(ProblemDefinitionAssistant,{key:'definition',description,disabled,onChange:setDescription}),
                    h(ConversationDraftAssistant,{key:'conversation',target:'new',description,disabled,store:draftStore,onChange:text=>{draftStore.editor('new',text);setDescription(text);}}),
                    h('label', { key: 'priority', style: { ...S.field, flex: '0 1 100px' } }, ['优先级', h('select', { key: 'input', 'aria-label': '优先级', value: priority, style: S.input, disabled, onChange: event => setPriority(event.target.value) }, priorities.map(value => h('option', { key: value, value }, PRIORITY_LABELS[value] ?? value)))]),
                    button(state.busy ? '正在创建…' : '创建任务', { key: 'submit', type: 'submit', disabled: disabled || !title.trim() || !priorities.length }),
                ]) : null,
                !state.doc && state.loading ? BoardPanelView(null) : state.doc ? BoardPanelView(state.doc, options) : null,
            ]);
        }
        function apply(ctx) {
            ctx.inject?.(['remote','remote.speech'],speechCtx=>{
                const current=speechCtx.remote.speech;setSpeechRemote(current);
                speechCtx.effect(()=>()=>{if(speechRemote===current)setSpeechRemote(null);},'task-board: existing local speech');
            });
            ctx.slots.inject('development.iteration.tasks', () => ctx.slots.register({ name: 'development.iteration.tasks' }, TaskBoardPanel));
        }
        exports.name = 'task-board';
        exports.inject = ['slots'];
        exports.apply = apply;
        exports.PANEL_ID = PANEL_ID;
        exports.__view = { toBoardView, toColumns, toColumn, toCard, toSummary, toPhase, shortId, isProjectionMissing, isEmptyBoard };
        exports.__render = { renderBoard, ColumnView, CardView, BoardPanelView, TaskBoardPanel, ProjectContextView, ProblemDefinitionAssistant, ConversationDraftAssistant, ConversationChanges, ConversationVoiceInput, S, COLORS };
        exports.__client = { createBoardClient, createTaskContextClient,openTaskDelivery,mutationRequest, acknowledgeSelection, transitionsFor, describeError, buildProblemDefinition,newConversationDraft,reviseConversationDraft,buildConversationDescription,createConversationDraftStore,createConversationVoiceClient,reviseConversationTarget,encodeWave };
        return module.exports;
    }
});
