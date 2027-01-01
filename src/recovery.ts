const statusMessage = document.querySelector<HTMLElement>('#update-status')!;
const retry = document.querySelector<HTMLButtonElement>('#retry-update')!;
const publishedAt = document.querySelector<HTMLMetaElement>('meta[name="juice-updated"]')!.content;

retry.addEventListener('click', () => location.reload());

function waitForRelease(workers: ServiceWorkerContainer) {
  const expectedTime = Date.parse(publishedAt);
  return new Promise<void>((resolve, reject) => {
    let asked: ServiceWorker | null = null;
    let channel: MessageChannel | undefined;

    function cleanUp() {
      clearTimeout(timeout);
      channel?.port1.close();
      workers.removeEventListener('controllerchange', check);
    }

    function check() {
      const controller = workers.controller;
      if (!controller || controller === asked) return;
      asked = controller;
      channel?.port1.close();
      channel = new MessageChannel();
      channel.port1.onmessage = (event: MessageEvent<unknown>) => {
        const receivedTime = typeof event.data === 'string' ? Date.parse(event.data) : NaN;
        if (!Number.isFinite(receivedTime) || receivedTime < expectedTime) return;
        cleanUp();
        resolve();
      };
      controller.postMessage('juice-rush-release-date', [channel.port2]);
    }

    const timeout = setTimeout(() => {
      cleanUp();
      reject(new Error('The new release did not activate'));
    }, 15_000);
    workers.addEventListener('controllerchange', check);
    check();
  });
}

async function recover() {
  if (!publishedAt) {
    statusMessage.textContent = 'The updater is available on the published site.';
    return;
  }
  if (!('serviceWorker' in navigator)) {
    statusMessage.textContent = 'Open Juice Rush in a browser with offline web app support.';
    return;
  }
  const workers = navigator.serviceWorker;
  const activated = waitForRelease(workers);
  void workers.register(new URL('./sw.js', document.baseURI), { updateViaCache: 'none' })
    .then((registration) => registration.update()).catch(() => {});
  try {
    await activated;
    location.replace(new URL('./', document.baseURI));
  } catch {
    statusMessage.textContent = 'The update hasn’t finished. Check your connection and try again.';
    retry.hidden = false;
  }
}

void recover();

export {};
