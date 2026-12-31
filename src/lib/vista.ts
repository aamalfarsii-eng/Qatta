// ما يقوله مشهد القسم: كم نورًا يبقى مضاء، وأي مرحلة من المبنى تظهر. الرسم في components/visual/Vista

/** مبنى المشروع: من الأساسات إلى مبنى مضيء، والمكتمل وحده يظهر بلا رافعة */
export const buildStage = (progress: number) => (progress >= 100 ? 6 : progress <= 0 ? 0 : Math.min(5, 1 + Math.floor(progress / 20)));

/** كم نورًا يبقى مضاء: ما دام فيه باقٍ يبقى واحد على الأقل */
export const lampsLeft = (left: number, total: number) => (left <= 0 ? 0 : Math.max(1, Math.round(Math.min(1, left) * total)));
