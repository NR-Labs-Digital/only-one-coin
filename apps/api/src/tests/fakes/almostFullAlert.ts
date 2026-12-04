import { ClassGroupAlmostFullAlert } from "@/infra/persistence/catalog/almostFullAlert.js";

/** The almost-full alert (OOC-216) the repository tests build with — the real one, on a test origin. */
export const TEST_ALMOST_FULL_ALERT = new ClassGroupAlmostFullAlert("https://backoffice.example.test");
