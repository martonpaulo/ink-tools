/**
 * The button and config queues hold a press that comes before the view listens (#302): a test
 * fails when a press is lost, given twice, or reaches the view when it ran headless.
 */
type Buttons = typeof import('../src/official/buttons');
type Sdk = typeof import('sn-plugin-lib');

function load(): {buttons: Buttons; sdk: Sdk} {
  let loaded: {buttons: Buttons; sdk: Sdk} | undefined;
  jest.isolateModules(() => {
    loaded = {
      buttons: require('../src/official/buttons'),
      sdk: require('sn-plugin-lib'),
    };
  });
  return loaded!;
}

/** The listener the module handed the SDK, called as the host calls it. */
function hostListener<T>(fn: unknown): T {
  return (fn as jest.Mock).mock.calls[0][0] as T;
}

type ButtonListener = {onButtonPress(event: {id: number}): void};
type ConfigListener = {onClick(): void};

describe('button queue', () => {
  it('keeps a press made before the view listens, and gives it once', () => {
    const {buttons, sdk} = load();
    expect(buttons.startButtonQueue().ok).toBe(true);
    hostListener<ButtonListener>(sdk.PluginManager.registerButtonListener).onButtonPress({id: 7});
    expect(buttons.takePendingButton()).toBe(7);
    expect(buttons.takePendingButton()).toBeNull();
  });

  it('keeps only the latest of two early presses', () => {
    const {buttons, sdk} = load();
    buttons.startButtonQueue();
    const host = hostListener<ButtonListener>(sdk.PluginManager.registerButtonListener);
    host.onButtonPress({id: 1});
    host.onButtonPress({id: 2});
    expect(buttons.takePendingButton()).toBe(2);
  });

  it('never queues a press the headless check takes', () => {
    const {buttons, sdk} = load();
    buttons.startButtonQueue(id => id === 5);
    const seen: number[] = [];
    buttons.onButtonEvent(press => seen.push(press.id));
    const host = hostListener<ButtonListener>(sdk.PluginManager.registerButtonListener);
    host.onButtonPress({id: 5});
    expect(seen).toEqual([]);
    expect(buttons.takePendingButton()).toBeNull();
    host.onButtonPress({id: 6});
    expect(seen).toEqual([6]);
  });

  it('stops giving presses to a view that stopped listening', () => {
    const {buttons, sdk} = load();
    buttons.startButtonQueue();
    const seen: number[] = [];
    const stop = buttons.onButtonEvent(press => seen.push(press.id));
    const host = hostListener<ButtonListener>(sdk.PluginManager.registerButtonListener);
    host.onButtonPress({id: 3});
    stop();
    host.onButtonPress({id: 4});
    expect(seen).toEqual([3]);
  });

  it('answers a failure when the host refuses the listener', () => {
    const {buttons, sdk} = load();
    (sdk.PluginManager.registerButtonListener as jest.Mock).mockImplementationOnce(() => {
      throw new Error('no host');
    });
    expect(buttons.startButtonQueue().ok).toBe(false);
  });
});

describe('config queue', () => {
  it('keeps a click made before the view listens, once, and still runs onClick', () => {
    const {buttons, sdk} = load();
    const onClick = jest.fn();
    expect(buttons.startConfigQueue(onClick).ok).toBe(true);
    hostListener<ConfigListener>(sdk.PluginManager.registerConfigButtonListener).onClick();
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(buttons.takePendingConfig()).toBe(true);
    expect(buttons.takePendingConfig()).toBe(false);
  });

  it('gives clicks to a listening view until it stops', () => {
    const {buttons, sdk} = load();
    buttons.startConfigQueue();
    const listener = jest.fn();
    const stop = buttons.onConfigClick(listener);
    const host = hostListener<ConfigListener>(sdk.PluginManager.registerConfigButtonListener);
    host.onClick();
    stop();
    host.onClick();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
