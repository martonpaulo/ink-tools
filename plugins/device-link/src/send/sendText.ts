/**
 * «Send Text» (#99): the lassoed handwriting, recognised on the tablet, goes to the chosen
 * LocalSend device as one text. The person reads it first and can cancel; nothing leaves the
 * tablet before «Send». The recognised text is never logged.
 */
import {
  Device,
  isPrivateAddress,
  parseTextPrepare,
  parseUpload,
  prepareUploadBody,
  prepareUploadUrl,
  textOffer,
  uploadUrl,
} from '../localsend/protocol';
import {Relay} from '../native';
import {copy} from '../copy';
import {Self} from '../settings/device';
import {
  answered,
  Attempt,
  Delivered,
  failed,
  loggedPost,
  Outcome,
  outcomeLine,
  postFailed,
  Relocate,
  sendLog,
  TIMEOUTS,
  withRelocation,
} from './sendPng';

/**
 * Offers one text and, when the receiver asks for it, uploads its bytes, at the device's new
 * address when the saved one does not answer (`relocate`); answers the send's outcome, whose line
 * is logged (#98). A sent text's target goes to `delivered` (#307).
 */
export async function sendText(
  native: Relay,
  sender: Self,
  device: Device,
  text: string,
  relocate?: Relocate,
  delivered?: Delivered,
): Promise<Outcome> {
  const outcome = await checkedText(native, sender, device, text, relocate, delivered);
  sendLog(`text: ${outcomeLine(outcome)}`);
  return outcome;
}

async function checkedText(
  native: Relay,
  sender: Self,
  device: Device,
  text: string,
  relocate: Relocate | undefined,
  delivered: Delivered | undefined,
): Promise<Outcome> {
  if (text.trim() === '') {
    return failed(copy.noText);
  }
  if (!isPrivateAddress(device.ip)) {
    return failed(copy.notLocal(device.alias));
  }
  return withRelocation(
    device,
    relocate,
    target => offerText(native, sender, target, text),
    delivered,
  );
}

async function offerText(
  native: Relay,
  sender: Self,
  device: Device,
  text: string,
): Promise<Attempt> {
  const pinned = device.protocol === 'https' ? device.fingerprint : null;
  const offer = textOffer(text);
  const prepared = await loggedPost('prepare-upload', () =>
    native.post(
      prepareUploadUrl(device),
      {'Content-Type': 'application/json'},
      prepareUploadBody(sender, offer),
      null,
      pinned,
      sender.identityFolder,
      TIMEOUTS.connectMs,
      TIMEOUTS.prepareMs,
    ),
  );
  if (!prepared.ok) {
    return postFailed(device, prepared.moduleCode);
  }
  const session = parseTextPrepare(prepared.value.status, prepared.value.body, offer.id);
  if (session.kind !== 'session') {
    return answered(session, device.alias);
  }
  const uploaded = await loggedPost('upload', () =>
    native.post(
      uploadUrl(device, session, offer.id),
      {'Content-Type': 'text/plain; charset=utf-8'},
      text,
      null,
      pinned,
      sender.identityFolder,
      TIMEOUTS.connectMs,
      TIMEOUTS.uploadMs,
    ),
  );
  return uploaded.ok
    ? answered(parseUpload(uploaded.value.status), device.alias)
    : postFailed(device, uploaded.moduleCode, 'upload');
}
