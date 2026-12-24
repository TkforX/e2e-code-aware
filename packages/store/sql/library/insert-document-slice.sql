INSERT INTO document_slices (
  document_id, document_version, position, heading, text, start_offset, end_offset
) VALUES (@documentId, @documentVersion, @position, @heading, @text, @start, @end);
