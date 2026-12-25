import { fakeUnsentDevice } from "../screen-test/fake-unsent-device.ts";
import { uploadStoreContract } from "../screen-test/upload-store-contract.ts";

// The website's version on a made-up phone. That a real browser keeps the records it is asked to is shown by e2e/member-resume.spec.ts.
uploadStoreContract("the website's", fakeUnsentDevice);
