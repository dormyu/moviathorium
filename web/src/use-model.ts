import { useEffect, useState } from "preact/hooks";
import assetUrl from "./model.json?url";
import { validateModel, type ItemModel } from "./ranker";

let cached: Promise<ItemModel> | undefined;

function load() {
  cached ??= fetch(assetUrl)
    .then(async (response) => {
      if (!response.ok) throw new Error("Unavailable model");
      return validateModel(await response.json());
    })
    .catch((error) => {
      cached = undefined;
      throw error;
    });
  return cached;
}

export function useModel() {
  const [model, setModel] = useState<ItemModel | null | undefined>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    setModel(undefined);
    load().then(
      (data) => active && setModel(data),
      () => active && setModel(null),
    );
    return () => {
      active = false;
    };
  }, [attempt]);
  return { model, retry: () => retry((n) => n + 1) };
}
