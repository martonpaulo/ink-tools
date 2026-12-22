/** The one native toast (#775): the system's own toast, short, with the caller's words. */
import {ToastAndroid} from 'react-native';
import {setPluginName, showToast} from '../src/toast';

describe('showToast', () => {
  it('passes the text and the short duration to the system toast', () => {
    const show = jest.spyOn(ToastAndroid, 'show').mockImplementation(() => {});
    showToast('Synced at 14:02.');
    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith('Synced at 14:02.', ToastAndroid.SHORT);
    show.mockRestore();
  });

  it('passes a long text whole, as the system wraps it', () => {
    const show = jest.spyOn(ToastAndroid, 'show').mockImplementation(() => {});
    const long = 'Synced 1,204 items across To-Do, Calendar and Digest at 14:02.';
    showToast(long);
    expect(show).toHaveBeenCalledWith(long, ToastAndroid.SHORT);
    show.mockRestore();
  });

  it('leads a toast with the plugin name it was given, once (#879)', () => {
    const show = jest.spyOn(ToastAndroid, 'show').mockImplementation(() => {});
    setPluginName('Puzzles');
    showToast('Copied.');
    showToast('Puzzles: Saved.');
    expect(show).toHaveBeenNthCalledWith(1, 'Puzzles: Copied.', ToastAndroid.SHORT);
    expect(show).toHaveBeenNthCalledWith(2, 'Puzzles: Saved.', ToastAndroid.SHORT);
    setPluginName(undefined);
    show.mockRestore();
  });
});
