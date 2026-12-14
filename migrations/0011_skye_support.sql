DROP TRIGGER support_message_logged;
CREATE TRIGGER support_message_logged AFTER INSERT ON support_messages BEGIN
 UPDATE support_threads SET updated=NEW.created,status=NEW.status,
 waiting=CASE WHEN NEW.author IN ('Team','Skye') THEN 0 ELSE 1 END
 WHERE id=NEW.thread AND NEW.author<>'Queue update';
 INSERT INTO operations_log(created,actor,action,reference,detail)
 VALUES(NEW.created,NEW.author,'Support message',NEW.thread,'Conversation status: '||NEW.status);
END;
