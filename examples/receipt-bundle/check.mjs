// File reads can resolve out of order. Only the most recent selection and
// click may publish a report, including a read or parse error.
export function bindCheck({ bundle, image, check, out }, verify) {
  let revision = 0;

  function invalidate() {
    revision++;
    out.textContent = '';
  }

  bundle.addEventListener('change', invalidate);
  image.addEventListener('change', invalidate);
  check.addEventListener('click', async () => {
    const request = ++revision;
    const bundleFile = bundle.files[0];
    const imageFile = image.files[0];
    if (!bundleFile || !imageFile) {
      out.textContent = 'Choose a bundle and an image.';
      return;
    }

    out.textContent = 'Checking…';
    try {
      const text = await bundleFile.text();
      if (request !== revision) return;
      const receipt = JSON.parse(text);
      const bytes = await imageFile.arrayBuffer();
      if (request !== revision) return;
      out.textContent = JSON.stringify(verify(receipt, new Uint8Array(bytes)), null, 2);
    } catch (error) {
      if (request !== revision) return;
      out.textContent = error instanceof Error ? error.message : String(error);
    }
  });
}
