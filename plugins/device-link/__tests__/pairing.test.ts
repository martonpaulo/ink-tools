/** The pairing line the Receive view keeps (#977): a code for its time, an end until the next code. */
import {clearPairing, pairingLine, showPairing} from '../src/receive/pairing';

afterEach(() => {
  clearPairing();
  jest.useRealTimers();
});

test('a code is gone once its time is up, and an end line stays', () => {
  jest.useFakeTimers();
  showPairing('code 1', 1000);
  expect(pairingLine()).toEqual({text: 'code 1', ends: false});
  jest.advanceTimersByTime(999);
  expect(pairingLine()).not.toBeNull();
  jest.advanceTimersByTime(1);
  expect(pairingLine()).toBeNull();
  showPairing('paired', null);
  jest.advanceTimersByTime(10 * 60 * 1000);
  expect(pairingLine()).toEqual({text: 'paired', ends: true});
});

test('an end line stops the code timer', () => {
  jest.useFakeTimers();
  showPairing('code', 1000);
  showPairing('paired', null);
  jest.advanceTimersByTime(5000);
  expect(pairingLine()).toEqual({text: 'paired', ends: true});
});
