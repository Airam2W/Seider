"""Implement the delivery function for your Gmail integration here."""


def send(*, to, subject, text, reply_to=None, attachment=None):
    """Send a message. attachment is PDF bytes or None.

    Return normally after delivery. Raise an exception if delivery fails.
    """
    raise NotImplementedError("Connect your Gmail delivery implementation here.")
