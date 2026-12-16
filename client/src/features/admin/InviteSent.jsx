import { CopyField } from '../../components/CopyField';

export const InviteSent = ({ email, link }) => (
  <>
    <p className="text-sm">
      An email is on its way to {email}.{' '}
      {link
        ? 'You can also share this link yourself. It is shown only now and works once.'
        : 'They already have an account, so only they get the link.'}
    </p>
    {link && <CopyField label="Invitation link" value={link} />}
  </>
);
