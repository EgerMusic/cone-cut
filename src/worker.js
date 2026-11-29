import loadHighs from 'highs';
import wasmUrl from 'highs/runtime?url';
import { calculate } from './solver.js';
self.onmessage = async ({ data }) => {
  try {
    const result = await calculate(data.config, data.options, {
      previous: data.previous,
      loadRuntime: () => loadHighs({ locateFile: () => wasmUrl }),
      onProgress: progress => self.postMessage({ progress }),
    });
    self.postMessage({ result });
  } catch (error) { self.postMessage({ error: error.message }); }
};
