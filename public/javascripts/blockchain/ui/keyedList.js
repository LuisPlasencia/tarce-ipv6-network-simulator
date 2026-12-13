// Updates a list of elements in place by key, so that new items can animate in and old ones keep their state
export function syncKeyedChildren(container, items, { keyOf, create, update }) {
  const existingByKey = new Map([...container.children].map((child) => [child.dataset.key, child]));
  const ordered = items.map((item) => {
    const key = String(keyOf(item));
    let element = existingByKey.get(key);
    if (element) {
      existingByKey.delete(key);
    } else {
      element = create(item);
      element.dataset.key = key;
      element.classList.add('is-new');
      setTimeout(() => element.classList.remove('is-new'), 1600);
    }
    update(element, item);
    return element;
  });
  for (const stale of existingByKey.values()) stale.remove();
  ordered.forEach((element, index) => {
    if (container.children[index] !== element) container.insertBefore(element, container.children[index] || null);
  });
}
