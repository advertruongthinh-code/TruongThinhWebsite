import { Button } from "../ui/Button.tsx";
import { place } from "./account.ts";
import { ASK, AWAY } from "./session.ts";
import { store } from "./store.ts";

// A page-wide message in place of the dock. While the CMS is open somewhere else it can be moved here (cms-account R3).
export const Gate = ({ message }: { message: string }) => (
  <div className="gate" id="gate" hidden={!message}>
    <p role="alert">{message}</p>
    {(message === ASK || message === AWAY) && (
      <div className="gate__actions">
        {message === ASK && <Button label="Không" onClick={() => store.set({ gate: AWAY })} />}
        <Button kind="primary" label="Dùng ở đây" onClick={place.take} />
      </div>
    )}
  </div>
);
