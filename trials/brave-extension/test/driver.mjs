// Drives the test page in a headless Brave, through the same launcher the owner runs.
import { openBrave, testPage } from "../open.mjs";

export async function drive(options) {
  const brave = await openBrave({ ...options, args: ["--headless=new", "--window-size=900,1400", ...options.args ?? []] });
  try {
    const page = await testPage(brave);
    const targetId = await page.open;
    const { sessionId } = await brave.send("Target.attachToTarget", { targetId, flatten: true });
    const evaluate = async (expression) => {
      const { result, exceptionDetails } = await brave.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    };
    const until = async (expression, ms = 30_000) => {
      for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 50))) if (await evaluate(expression)) return;
      throw new Error(`never became true: ${expression}; the page says: ${await evaluate("document.body.innerText")}`);
    };
    const text = (id) => evaluate(`document.getElementById("${id}").textContent`);
    const press = async (id, ms) => {
      await until(`!document.getElementById("${id}").disabled`, 2_000);
      await evaluate(`document.getElementById("${id}").click()`);
      await until(`/^(Passed|Failed)/.test(document.getElementById("${id}-result").textContent)`, ms);
      return text(`${id}-result`);
    };
    const fill = async (form, values) => {
      for (const [id, value] of Object.entries(values)) await evaluate(`document.getElementById("${id}").value = ${JSON.stringify(value)}`);
      await evaluate(`document.querySelector("#${form} button").click()`);
    };
    const shot = async () => Buffer.from((await brave.send("Page.captureScreenshot", { captureBeyondViewport: true }, sessionId)).data, "base64");
    await until("document.documentElement.dataset.ready === 'true'");
    return { brave, page, targetId, evaluate, until, text, press, fill, shot };
  } catch (error) { await brave.finish(); throw error; }
}
